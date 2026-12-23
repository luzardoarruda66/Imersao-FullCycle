"""`POST /v1/pedidos`: o BFF entrega um pedido ao agente, que é atendido em segundo plano (plano da F08-T04)."""

import logging
import time
from typing import Annotated, Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator
from redis.exceptions import RedisError

from agents_service.chat_api import MESSAGE_TEXT_MAX
from agents_service.errors import AppError, ErrorBody
from agents_service.service_auth import require_service

logger = logging.getLogger(__name__)


class Solicitante(BaseModel):
    """Quem pediu, como a sessão do BFF o conhece."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    nome: str = Field(min_length=1, max_length=80)
    administrador: StrictBool
    permissao_dados: StrictBool


class PedidoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # O identificador de pedido, que a API do chat criou com a mensagem.
    id: UUID
    # O id do agente no catálogo (`catalogo_id`).
    agente: str = Field(min_length=1)
    texto: str = Field(min_length=1, max_length=MESSAGE_TEXT_MAX)
    solicitante: Solicitante
    # Nome IANA do fuso do navegador de quem pediu.
    fuso: str = Field(min_length=1, max_length=64)

    @field_validator("fuso")
    @classmethod
    def _known_time_zone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError, ValueError:
            raise ValueError("fuso desconhecido") from None
        return value


def _error(description: str) -> dict[str, Any]:
    return {"model": ErrorBody, "description": description}


router = APIRouter()


@router.post(
    "/v1/pedidos",
    status_code=202,
    response_class=Response,
    responses={
        202: {"description": "Pedido aceito; o atendimento segue em segundo plano"},
        400: _error("dados_invalidos (details.campos)"),
        401: _error("credencial_invalida"),
        404: _error("agente_inexistente"),
        429: _error("limite_de_pedidos (details.segundos_restantes, de 1 a 60)"),
        500: _error("erro_interno"),
        503: _error("servico_indisponivel (Redis fora)"),
    },
)
async def create_pedido(pedido: PedidoIn, request: Request, _: Annotated[None, Depends(require_service)]) -> Response:
    accepted_at = time.monotonic()
    state = request.app.state
    # Credencial, corpo, agente e só então o limite: o pedido recusado por outro motivo não gasta a cota.
    if not state.attendant.knows(pedido.agente):
        raise AppError("agente_inexistente", 404, "Agente inexistente.")
    person_id = str(pedido.solicitante.id)
    try:
        seconds_left = await state.rate_limiter.check(person_id)
    except RedisError as error:
        logger.error(
            "Redis fora ao conferir o limite de pedidos (%s)", type(error).__name__, extra={"pedido_id": str(pedido.id)}
        )
        raise AppError("servico_indisponivel", 503, "Serviço indisponível.") from None
    if seconds_left is not None:
        logger.warning(
            "Limite de pedidos atingido",
            extra={"pedido_id": str(pedido.id), "pessoa": person_id, "segundos_restantes": seconds_left},
        )
        raise AppError("limite_de_pedidos", 429, "Muitos pedidos em pouco tempo.", {"segundos_restantes": seconds_left})
    state.dispatcher.submit(state.attendant.attend(pedido, accepted_at))
    return Response(status_code=202)
