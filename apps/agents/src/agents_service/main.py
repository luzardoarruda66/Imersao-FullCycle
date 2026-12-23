"""App FastAPI do Serviço de agentes. As rotas chamam o `Runner` do ADK de cada agente (LLD, seção 1)."""

import asyncio
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, suppress
from typing import Any, Literal

from fastapi import FastAPI, Request, Response
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from pydantic import BaseModel

from agents_service import rate_limit
from agents_service.attendance import SHUTDOWN_GRACE_S, Attendant, Dispatcher
from agents_service.catalog import APP_BUILDERS, CATALOG
from agents_service.chat_api import ChatApiClient
from agents_service.config import get_settings
from agents_service.errors import install_error_handlers
from agents_service.logs import configure_logging
from agents_service.models import build_model
from agents_service.pedidos import router as pedidos_router
from agents_service.rate_limit import RateLimiter
from agents_service.registration import Readiness, register_until_done
from agents_service.service_auth import token_digest


class Health(BaseModel):
    status: Literal["ok", "registrando"]


def _lifespan(now: Callable[[], float]) -> Callable[[FastAPI], Any]:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        configure_logging()
        # Falta de variável obrigatória derruba a subida, com o nome da variável na mensagem.
        settings = get_settings()
        client = ChatApiClient(str(settings.chat_api_url), settings.bot_token.get_secret_value())
        redis = rate_limit.create_redis(str(settings.redis_url))
        model = build_model(settings)
        # Um `Runner` por agente do catálogo; a sessão de cada pedido nasce e morre no atendimento.
        runners = {
            agent_id: Runner(app=build(model), session_service=InMemorySessionService())
            for agent_id, build in APP_BUILDERS.items()
        }
        dispatcher = Dispatcher()
        readiness = Readiness()
        app.state.readiness = readiness
        app.state.service_token_digest = token_digest(settings.service_token.get_secret_value())
        app.state.rate_limiter = RateLimiter(redis, now=now)
        app.state.attendant = Attendant(runners, client, settings.model)
        app.state.dispatcher = dispatcher
        # O registro roda em segundo plano, para a app já responder 503 no `/health` enquanto ele não termina.
        registration = asyncio.create_task(register_until_done(client, CATALOG, readiness))
        try:
            yield
        finally:
            registration.cancel()
            with suppress(asyncio.CancelledError):
                await registration
            # O pedido que passar do prazo é cancelado e expira pela validade na API do chat.
            await dispatcher.stop(SHUTDOWN_GRACE_S)
            for runner in runners.values():
                await runner.close()
            await redis.aclose()
            await client.aclose()

    return lifespan


def _openapi_without_422(app: FastAPI) -> Callable[[], dict[str, Any]]:
    """A entrada fora do schema responde 400 `dados_invalidos`, e não o 422 que o FastAPI documenta."""
    original = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            schema = original()
            for path in schema.get("paths", {}).values():
                for operation in path.values():
                    operation.get("responses", {}).pop("422", None)
            schemas = schema.get("components", {}).get("schemas", {})
            schemas.pop("HTTPValidationError", None)
            schemas.pop("ValidationError", None)
            app.openapi_schema = schema
        return app.openapi_schema

    return openapi


def create_app(now: Callable[[], float] = time.time) -> FastAPI:
    """`now` é o relógio do limite de pedidos, que os testes trocam."""
    app = FastAPI(title="Serviço de agentes", version="0.1.0", lifespan=_lifespan(now))
    install_error_handlers(app)
    app.include_router(pedidos_router)

    @app.get("/health", responses={503: {"model": Health, "description": "Catálogo ainda não registrado"}})
    async def health(request: Request, response: Response) -> Health:
        readiness: Readiness = request.app.state.readiness
        if not readiness.ready:
            response.status_code = 503
            return Health(status="registrando")
        return Health(status="ok")

    app.openapi = _openapi_without_422(app)  # type: ignore[method-assign]
    return app


app = create_app()
