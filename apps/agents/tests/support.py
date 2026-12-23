"""Peças comuns dos testes do atendimento."""

import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Any

from google.adk.models.base_llm import BaseLlm
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService

from agents_service.agents.assistente.agent import build_app
from agents_service.attendance import Attendant
from agents_service.chat_api import ChatApiClient
from agents_service.models import request_cost
from agents_service.pedidos import PedidoIn
from tests.conftest import BOT_TOKEN, CHAT_API_URL

TEXTO_DO_PEDIDO = "Quem é você? segredo-do-pedido"


def pedido(**changes: Any) -> PedidoIn:
    body: dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "agente": "assistente",
        "texto": TEXTO_DO_PEDIDO,
        "solicitante": {"id": str(uuid.uuid4()), "nome": "Ana", "administrador": False, "permissao_dados": False},
        "fuso": "America/Sao_Paulo",
    }
    body.update(changes)
    return PedidoIn.model_validate(body)


@asynccontextmanager
async def attendant(
    model: BaseLlm,
    model_name: str = "teste/roteirizado",
    cost_of: Callable[[str, int, int], float] = lambda name, prompt, completion: 0.001,
    model_timeout_s: float = 5,
) -> AsyncIterator[tuple[Attendant, Runner]]:
    runner = Runner(app=build_app(model), session_service=InMemorySessionService())
    client = ChatApiClient(CHAT_API_URL, BOT_TOKEN)
    try:
        yield (
            Attendant({"assistente": runner}, client, model_name, cost_of, model_timeout_s, reply_retry_wait_s=0),
            runner,
        )
    finally:
        await runner.close()
        await client.aclose()


__all__ = ["TEXTO_DO_PEDIDO", "attendant", "pedido", "request_cost"]
