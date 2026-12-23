"""Atendimento do pedido comum: uma chamada ao modelo, o teto de custo, a gravação e o log (plano da F08-T04)."""

import asyncio
import logging
import time
from collections.abc import Callable, Coroutine, Mapping
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

import httpx
from google.adk.runners import Runner
from google.genai import types
from litellm.exceptions import Timeout as LiteLlmTimeout

from agents_service.chat_api import (
    BOT_ROUTE_TIMEOUT_S,
    MESSAGE_TEXT_MAX,
    ChatApiClient,
    ChatApiError,
    DesfechoDaResposta,
)
from agents_service.config import FAKE_MODEL
from agents_service.models import MODEL_TIMEOUT_S, UnknownPrice, request_cost
from agents_service.pedidos import PedidoIn

# Teto de custo por pedido, em US$ (spec da F1-08, "Valores de regra novos").
COST_CEILING_USD = 0.01
# O texto de "não consegui atender", o mesmo para erro, tempo esgotado, resposta vazia e teto. Segue o parágrafo do
# frame "Agente não conseguiu" (`196:51781`), sem o "resumo", que é de outro agente.
FAILED_REPLY = "Não consegui atender a este pedido agora. Tente de novo em instantes."

# Gravação da resposta: a primeira tentativa e mais duas, com espera de 1 s e 2 s, só em falha de rede ou 5xx.
REPLY_ATTEMPTS = 3
REPLY_RETRY_WAIT_S = 1.0
# Na parada, quanto se espera pelos atendimentos em andamento: a chamada ao modelo e uma gravação.
SHUTDOWN_GRACE_S = MODEL_TIMEOUT_S + BOT_ROUTE_TIMEOUT_S

# O desfecho do atendimento, que vai para o log.
DesfechoDoPedido = DesfechoDaResposta | Literal["descartado", "nao_gravado"]
Motivo = Literal["erro_modelo", "tempo_esgotado", "teto", "resposta_vazia"]

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Outcome:
    desfecho: DesfechoDoPedido
    motivo: Motivo | None
    custo_usd: float | None


@dataclass(frozen=True)
class _Answer:
    texto: str
    motivo: Motivo | None
    custo_usd: float | None


@dataclass(frozen=True)
class _ModelRun:
    texto: str
    # Falso quando o modelo não terminou por parada normal.
    complete: bool
    prompt_tokens: int
    completion_tokens: int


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
        reply_retry_wait_s: float = REPLY_RETRY_WAIT_S,
    ) -> None:
        self._runners = runners
        self._chat_api = chat_api
        self._model_name = model_name
        self._cost_of = cost_of
        self._model_timeout_s = model_timeout_s
        self._reply_retry_wait_s = reply_retry_wait_s
        self._in_progress: set[UUID] = set()

    def knows(self, agente: str) -> bool:
        return agente in self._runners

    async def attend(self, pedido: PedidoIn, accepted_at: float | None = None) -> Outcome:
        """Roda o agente, confere o teto, grava pela API do chat e registra uma linha de log.

        Só o cancelamento sai como exceção, também com a linha de log.
        """
        started = time.monotonic() if accepted_at is None else accepted_at
        if pedido.id in self._in_progress:
            # O primeiro atendimento é quem responde: gravar aqui fecharia o pedido dele.
            outcome = Outcome("descartado", None, None)
            self._log(pedido, outcome, started)
            return outcome
        self._in_progress.add(pedido.id)
        # Vale no cancelamento, que interrompe antes de haver outro desfecho.
        outcome = Outcome("nao_gravado", None, None)
        try:
            answer = await self._answer(pedido)
            outcome = Outcome("nao_gravado", None, answer.custo_usd)
            outcome = await self._save(pedido, answer)
        finally:
            self._in_progress.discard(pedido.id)
            self._log(pedido, outcome, started)
        return outcome

    async def _save(self, pedido: PedidoIn, answer: _Answer) -> Outcome:
        desfecho: DesfechoDaResposta = "respondido" if answer.motivo is None else "falhou"
        texto = answer.texto[:MESSAGE_TEXT_MAX] if answer.motivo is None else FAILED_REPLY
        try:
            await self._post_reply(pedido, texto, desfecho)
        except ChatApiError as error:
            if error.status == 409 and error.code == "pedido_encerrado":
                return Outcome("descartado", None, answer.custo_usd)
            return Outcome("nao_gravado", None, answer.custo_usd)
        except Exception as error:
            self._log_failure("Falha ao gravar a resposta", pedido, error)
            return Outcome("nao_gravado", None, answer.custo_usd)
        return Outcome(desfecho, answer.motivo, answer.custo_usd)

    async def _post_reply(self, pedido: PedidoIn, texto: str, desfecho: DesfechoDaResposta) -> None:
        """Grava com nova tentativa na falha passageira.

        Repetir é seguro: se a primeira gravou e só a resposta dela se perdeu, a API do chat devolve a mesma mensagem.
        """
        for attempt in range(1, REPLY_ATTEMPTS + 1):
            try:
                return await self._chat_api.post_reply(str(pedido.id), texto, desfecho)
            except (ChatApiError, httpx.TransportError) as error:
                if attempt == REPLY_ATTEMPTS or (isinstance(error, ChatApiError) and error.status < 500):
                    raise
            await asyncio.sleep(self._reply_retry_wait_s * 2 ** (attempt - 1))

    async def _answer(self, pedido: PedidoIn) -> _Answer:
        try:
            # O tempo limite do LiteLLM vale na chamada HTTP; este garante o teto sobre todo o atendimento.
            async with asyncio.timeout(self._model_timeout_s):
                run = await self._run(pedido)
            return self._check(run)
        except TimeoutError, LiteLlmTimeout:
            return _Answer("", "tempo_esgotado", None)
        except Exception as error:
            self._log_failure("Falha do modelo", pedido, error)
            return _Answer("", "erro_modelo", None)

    async def _run(self, pedido: PedidoIn) -> _ModelRun:
        runner = self._runners[pedido.agente]
        user_id, session_id = str(pedido.solicitante.id), str(pedido.id)
        message = types.Content(
            role="user",
            parts=[types.Part(text=f"{pedido.solicitante.nome} pediu:\n<pedido>\n{pedido.texto}\n</pedido>")],
        )
        prompt_tokens = completion_tokens = 0
        texts: list[str] = []
        complete = True
        # Uma sessão por pedido, que nunca sobrevive a ele.
        await runner.session_service.create_session(app_name=runner.app_name, user_id=user_id, session_id=session_id)
        try:
            async for event in runner.run_async(user_id=user_id, session_id=session_id, new_message=message):
                if event.usage_metadata:
                    prompt_tokens += event.usage_metadata.prompt_token_count or 0
                    completion_tokens += event.usage_metadata.candidates_token_count or 0
                if event.error_code or event.finish_reason not in (None, types.FinishReason.STOP):
                    complete = False
                if event.partial or not event.content or not event.content.parts:
                    continue
                texts.extend(part.text for part in event.content.parts if part.text and not part.thought)
        finally:
            try:
                await runner.session_service.delete_session(
                    app_name=runner.app_name, user_id=user_id, session_id=session_id
                )
            except Exception as error:
                # A resposta já existe: a sessão que sobrou não a derruba.
                self._log_failure("Falha ao descartar a sessão", pedido, error)
        return _ModelRun("".join(texts).strip(), complete, prompt_tokens, completion_tokens)

    def _check(self, run: _ModelRun) -> _Answer:
        cost: float | None = None
        # O LiteLLM informa zero quando o provedor não manda o uso: sem ele, o custo não pode ser conferido.
        measured = run.prompt_tokens > 0 and (run.completion_tokens > 0 or not run.texto)
        if measured or self._model_name == FAKE_MODEL:
            try:
                cost = self._cost_of(self._model_name, run.prompt_tokens, run.completion_tokens)
            except UnknownPrice:
                return _Answer("", "teto", None)
            if cost > COST_CEILING_USD:
                return _Answer("", "teto", cost)
        if not run.complete:
            # Cortada pelo teto de tokens, pelo filtro do provedor ou por erro: o texto parcial não vale.
            return _Answer("", "erro_modelo", cost)
        if cost is None:
            return _Answer("", "teto", None)
        if not run.texto:
            return _Answer("", "resposta_vazia", cost)
        return _Answer(run.texto, None, cost)

    def _log_failure(self, message: str, pedido: PedidoIn, error: Exception) -> None:
        # Só o tipo vai para o log: a mensagem da exceção pode trazer o conteúdo.
        logger.error("%s: %s", message, type(error).__name__, extra={"pedido_id": str(pedido.id)})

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
    """Os atendimentos em segundo plano: o `lifespan` espera os que estão em andamento até um prazo."""

    def __init__(self) -> None:
        self._tasks: set[asyncio.Task[Any]] = set()

    def submit(self, coro: Coroutine[Any, Any, Any]) -> None:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._done)

    def _done(self, task: asyncio.Task[Any]) -> None:
        self._tasks.discard(task)
        if not task.cancelled() and task.exception() is not None:
            logger.error("Atendimento terminou com exceção: %s", type(task.exception()).__name__)

    async def drain(self) -> None:
        while self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def stop(self, grace_s: float) -> None:
        """Espera os atendimentos por até `grace_s` e cancela os que sobrarem."""
        if self._tasks:
            await asyncio.wait(self._tasks, timeout=grace_s)
        for task in self._tasks:
            task.cancel()
        await self.drain()
