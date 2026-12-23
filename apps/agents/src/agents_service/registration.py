"""Registro do catálogo na subida: tenta até dar certo, com espera crescente (spec da F1-08, "Solução")."""

import asyncio
import logging
from collections.abc import Awaitable, Callable, Sequence

import httpx

from agents_service.chat_api import CatalogEntry, ChatApiClient, ChatApiError

RETRY_FIRST_S = 1.0
RETRY_MAX_S = 30.0

logger = logging.getLogger(__name__)


class Readiness:
    """Marca de pronto do serviço: o `GET /health` só responde 200 depois do registro."""

    def __init__(self) -> None:
        self.ready = False

    def mark_ready(self) -> None:
        self.ready = True


async def register_until_done(
    client: ChatApiClient,
    catalog: Sequence[CatalogEntry],
    readiness: Readiness,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> None:
    """Tenta sem limite; a espera começa em 1 s e dobra até 30 s.

    Um 4xx (credencial ou catálogo errados) sai em `error`, mas também tenta de novo: a correção vale sem reiniciar.
    """
    delay = RETRY_FIRST_S
    while True:
        try:
            await client.register_catalog(catalog)
        except ChatApiError as error:
            level = logging.ERROR if 400 <= error.status < 500 else logging.WARNING
            logger.log(level, "Registro do catálogo falhou (%s); nova tentativa em %s s", error, delay)
        except httpx.HTTPError as error:
            logger.warning("Registro do catálogo falhou (%s); nova tentativa em %s s", type(error).__name__, delay)
        else:
            readiness.mark_ready()
            logger.info("Catálogo registrado na API do chat: %s", ", ".join(entry.id for entry in catalog))
            return
        await sleep(delay)
        delay = min(delay * 2, RETRY_MAX_S)
