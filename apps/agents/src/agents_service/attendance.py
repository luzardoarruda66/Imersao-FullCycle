"""Atendimento do pedido comum: uma chamada ao modelo, o teto de custo, a gravação e o log (plano da F08-T04)."""

import asyncio
import logging
import time
from collections.abc import Callable, Coroutine, Mapping
from dataclasses import dataclass
from typing import Any, Literal

import httpx
from google.adk.runners import Runner
from google.genai import types
from litellm.exceptions import Timeout as LiteLlmTimeout

from agents_service.chat_api import MESSAGE_TEXT_MAX, ChatApiClient, ChatApiError
from agents_service.models import MODEL_TIMEOUT_S, UnknownPrice, request_cost
from agents_service.pedidos import PedidoIn

# Teto de custo por pedido, em US$ (spec da F1-08, "Valores de regra novos").
COST_CEILING_USD = 0.01
# O texto de "não consegui atender", o mesmo para erro, tempo esgotado, resposta vazia e teto. Segue o parágrafo do
# frame "Agente não conseguiu" (`196:51781`), sem o "resumo", que é de outro agente.
FAILED_REPLY = "Não consegui atender a este pedido agora. Tente de novo em instantes."

Desfecho = Literal["respondido", "falhou", "descartado", "nao_gravado"]
Motivo = Literal["erro_modelo", "tempo_esgotado", "teto", "resposta_vazia"]

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Outcome:
    desfecho: Desfecho
    motivo: Motivo | None
    custo_usd: float | None


@dataclass(frozen=True)
class _Answer:
    texto: str
    motivo: Motivo | None
    custo_usd: float | None


def _log_level(outcome: Outcome) -> int:
    if outcome.desfecho == "nao_gravado" or outcome.motivo in ("erro_modelo", "tempo_esgotado"):
        return logging.ERROR
    if outcome.motivo == "teto":
        return logging.WARNING
    return logging.INFO


class Attendant:
    def __init__(
        self,
        runners: Mapping[str, Runner],
        chat_api: ChatApiClient,
        model_name: str,
        cost_of: Callable[[str, int, int], float] = request_cost,
        model_timeout_s: float = MODEL_TIMEOUT_S,
    ) -> None:
        self._runners = runners
        self._chat_api = chat_api
        self._model_name = model_name
        self._cost_of = cost_of
        self._model_timeout_s = model_timeout_s

    def knows(self, agente: str) -> bool:
        return agente in self._runners

    async def attend(self, pedido: PedidoIn, accepted_at: float | None = None) -> Outcome:
        """Roda o agente, confere o teto, grava pela API do chat e registra uma linha de log. Nunca levanta."""
        started = time.monotonic() if accepted_at is None else accepted_at
        answer = await self._answer(pedido)
        desfecho: Literal["respondido", "falhou"]
        if answer.motivo is None:
            texto, desfecho = answer.texto[:MESSAGE_TEXT_MAX], "respondido"
        else:
            texto, desfecho = FAILED_REPLY, "falhou"
        outcome = Outcome(desfecho, answer.motivo, answer.custo_usd)
        try:
            await self._chat_api.post_reply(str(pedido.id), texto, desfecho)
        except ChatApiError as error:
            gone = error.status == 409 and error.code == "pedido_encerrado"
            outcome = Outcome("descartado" if gone else "nao_gravado", None, answer.custo_usd)
        except httpx.HTTPError:
            outcome = Outcome("nao_gravado", None, answer.custo_usd)
        self._log(pedido, outcome, started)
        return outcome

    async def _answer(self, pedido: PedidoIn) -> _Answer:
        runner = self._runners[pedido.agente]
        user_id, session_id = str(pedido.solicitante.id), str(pedido.id)
        message = types.Content(
            role="user",
            parts=[types.Part(text=f"{pedido.solicitante.nome} pediu:\n<pedido>\n{pedido.texto}\n</pedido>")],
        )
        prompt_tokens = completion_tokens = 0
        texts: list[str] = []
        model_error = False
        # Uma sessão por pedido, que nunca sobrevive a ele.
        await runner.session_service.create_session(app_name=runner.app_name, user_id=user_id, session_id=session_id)
        try:
            # O tempo limite do LiteLLM vale na chamada HTTP; este garante o teto sobre todo o atendimento.
            async with asyncio.timeout(self._model_timeout_s):
                async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=message):
                    if event.usage_metadata:
                        prompt_tokens += event.usage_metadata.prompt_token_count or 0
                        completion_tokens += event.usage_metadata.candidates_token_count or 0
                    model_error = model_error or bool(event.error_code)
                    if event.partial or not event.content or not event.content.parts:
                        continue
                    texts.extend(part.text for part in event.content.parts if part.text and not part.thought)
        except TimeoutError, LiteLlmTimeout:
            return _Answer("", "tempo_esgotado", None)
        except Exception as error:
            # Só o tipo vai para o log: a mensagem do provedor pode trazer o conteúdo.
            logger.error("Falha do modelo: %s", type(error).__name__, extra={"pedido_id": session_id})
            return _Answer("", "erro_modelo", None)
        finally:
            await runner.session_service.delete_session(
                app_name=runner.app_name, user_id=user_id, session_id=session_id
            )
        try:
            cost = self._cost_of(self._model_name, prompt_tokens, completion_tokens)
        except UnknownPrice:
            return _Answer("", "teto", None)
        if cost > COST_CEILING_USD:
            return _Answer("", "teto", cost)
        texto = "".join(texts).strip()
        if not texto:
            return _Answer("", "erro_modelo" if model_error else "resposta_vazia", cost)
        return _Answer(texto, None, cost)

    def _log(self, pedido: PedidoIn, outcome: Outcome, started: float) -> None:
        fields: dict[str, Any] = {
            "pedido_id": str(pedido.id),
            "agente": pedido.agente,
            "desfecho": outcome.desfecho,
            "duracao_ms": round((time.monotonic() - started) * 1000),
            "custo_usd": outcome.custo_usd,
        }
        if outcome.desfecho == "falhou":
            fields["motivo"] = outcome.motivo
        logger.log(_log_level(outcome), "Fim do pedido ao agente: %s", outcome.desfecho, extra=fields)


class Dispatcher:
    """Os atendimentos em segundo plano: o `lifespan` cancela os que estão em andamento, e os testes esperam."""

    def __init__(self) -> None:
        self._tasks: set[asyncio.Task[Any]] = set()

    def submit(self, coro: Coroutine[Any, Any, Any]) -> None:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._done)

    def _done(self, task: asyncio.Task[Any]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and task.exception() is not None:
            logger.error("Atendimento terminou com exceção", exc_info=task.exception())

    async def drain(self) -> None:
        while self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def cancel_all(self) -> None:
        for task in self._tasks:
            task.cancel()
        await self.drain()
