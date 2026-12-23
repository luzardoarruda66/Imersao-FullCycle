import asyncio
import logging
from collections.abc import AsyncGenerator, Iterator

import fakeredis
import httpx
import pytest
import respx
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from pydantic import Field

from agents_service import rate_limit
from agents_service.config import get_settings
from agents_service.logs import SILENCED_LOGGERS, TYPE_ONLY_LOGGERS

CHAT_API_URL = "http://chat-api:3001"
BOT_TOKEN = "bot-token-de-teste-com-mais-de-32-caracteres"
SERVICE_TOKEN = "service-token-de-teste-com-mais-de-32-caracteres"


@pytest.fixture(autouse=True)
def _settings(monkeypatch: pytest.MonkeyPatch) -> None:
    # Os testes não leem o `.env` local: tudo vem daqui.
    monkeypatch.setenv("CHAT_API_URL", CHAT_API_URL)
    monkeypatch.setenv("REDIS_URL", "redis://redis:6379")
    monkeypatch.setenv("MODEL", "teste/eco")
    monkeypatch.delenv("MODEL_API_KEY", raising=False)
    monkeypatch.setenv("SERVICE_TOKEN", SERVICE_TOKEN)
    monkeypatch.setenv("BOT_TOKEN", BOT_TOKEN)
    monkeypatch.setenv("AGENTS_ENV", "test")
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def _restore_logging() -> Iterator[None]:
    """O `configure_logging`, que o `lifespan` chama, vale para o processo: cada teste devolve o que achou."""
    loggers = [logging.getLogger(name) for name in ("agents_service", *SILENCED_LOGGERS, *TYPE_ONLY_LOGGERS)]
    before = [(item, item.level, item.handlers[:], item.filters[:]) for item in loggers]
    yield
    for item, level, handlers, filters in before:
        item.setLevel(level)
        item.handlers[:] = handlers
        item.filters[:] = filters


@pytest.fixture(autouse=True)
def redis_server(monkeypatch: pytest.MonkeyPatch) -> fakeredis.FakeServer:
    """O Redis falso que o `lifespan` recebe; `connected = False` o derruba."""
    server = fakeredis.FakeServer()
    monkeypatch.setattr(rate_limit, "create_redis", lambda url: fakeredis.FakeAsyncRedis(server=server))
    return server


@pytest.fixture(autouse=True)
def chat_api() -> Iterator[respx.MockRouter]:
    """A API do chat falsa: responde 204 ao registro e 201 à resposta; cada teste troca o que precisar."""
    with respx.mock(base_url=CHAT_API_URL, assert_all_called=False) as router:
        router.put("/v1/bot/catalogo", name="catalogo").mock(return_value=httpx.Response(204))
        router.post(path__regex=r"^/v1/bot/pedidos/(?P<id>[^/]+)/resposta$", name="resposta").mock(
            return_value=httpx.Response(201, json={})
        )
        yield router


class ScriptedLlm(BaseLlm):
    """O modelo dos testes: responde `reply`, levanta `error`, demora `delay_s` e informa o uso e o fim pedidos."""

    model: str = "teste/roteirizado"
    reply: str = "Olá, sou o Assistente."
    error: Exception | None = None
    delay_s: float = 0
    prompt_tokens: int = 100
    completion_tokens: int = 50
    usage: bool = True
    finish_reason: types.FinishReason | None = None
    error_code: str | None = None
    requests: list[LlmRequest] = Field(default_factory=list)

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse]:
        self.requests.append(llm_request)
        if self.delay_s:
            await asyncio.sleep(self.delay_s)
        if self.error is not None:
            raise self.error
        yield LlmResponse(
            content=types.Content(role="model", parts=[types.Part(text=self.reply)] if self.reply else []),
            usage_metadata=types.GenerateContentResponseUsageMetadata(
                prompt_token_count=self.prompt_tokens,
                candidates_token_count=self.completion_tokens,
                total_token_count=self.prompt_tokens + self.completion_tokens,
            )
            if self.usage
            else None,
            finish_reason=self.finish_reason,
            error_code=self.error_code,
        )
