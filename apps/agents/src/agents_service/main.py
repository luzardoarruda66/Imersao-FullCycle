"""App FastAPI do Serviço de agentes. As rotas chamarão o `Runner` do ADK de cada agente (LLD, seção 1)."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from typing import Literal

from fastapi import FastAPI, Request, Response
from pydantic import BaseModel

from agents_service.catalog import CATALOG
from agents_service.chat_api import ChatApiClient
from agents_service.config import get_settings
from agents_service.registration import Readiness, register_until_done


class Health(BaseModel):
    status: Literal["ok", "registrando"]


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Falta de variável obrigatória derruba a subida, com o nome da variável na mensagem.
    settings = get_settings()
    client = ChatApiClient(str(settings.chat_api_url), settings.bot_token.get_secret_value())
    readiness = Readiness()
    app.state.readiness = readiness
    # O registro roda em segundo plano, para a app já responder 503 no `/health` enquanto ele não termina.
    registration = asyncio.create_task(register_until_done(client, CATALOG, readiness))
    try:
        yield
    finally:
        registration.cancel()
        with suppress(asyncio.CancelledError):
            await registration
        await client.aclose()


def create_app() -> FastAPI:
    app = FastAPI(title="Serviço de agentes", version="0.1.0", lifespan=lifespan)

    @app.get("/health", responses={503: {"model": Health, "description": "Catálogo ainda não registrado"}})
    async def health(request: Request, response: Response) -> Health:
        readiness: Readiness = request.app.state.readiness
        if not readiness.ready:
            response.status_code = 503
            return Health(status="registrando")
        return Health(status="ok")

    return app


app = create_app()
