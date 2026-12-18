"""App FastAPI do Serviço de agentes. As rotas chamarão o `Runner` do ADK de cada agente (LLD, seção 1)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from pydantic import BaseModel

from agents_service.config import get_settings


class Health(BaseModel):
    status: str


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Falta de variável obrigatória derruba a subida, com o nome da variável na mensagem.
    get_settings()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Serviço de agentes", version="0.1.0", lifespan=lifespan)

    @app.get("/health")
    async def health() -> Health:
        return Health(status="ok")

    return app


app = create_app()
