from collections.abc import Iterator

import httpx
import pytest
import respx

from agents_service.config import get_settings

CHAT_API_URL = "http://chat-api:3001"
BOT_TOKEN = "bot-token-de-teste-com-mais-de-32-caracteres"


@pytest.fixture(autouse=True)
def _settings(monkeypatch: pytest.MonkeyPatch) -> None:
    # Os testes não leem o `.env` local: tudo vem daqui.
    monkeypatch.setenv("CHAT_API_URL", CHAT_API_URL)
    monkeypatch.setenv("REDIS_URL", "redis://redis:6379")
    monkeypatch.setenv("MODEL", "teste/eco")
    monkeypatch.delenv("MODEL_API_KEY", raising=False)
    monkeypatch.setenv("SERVICE_TOKEN", "service-token-de-teste")
    monkeypatch.setenv("BOT_TOKEN", BOT_TOKEN)
    monkeypatch.setenv("AGENTS_ENV", "test")
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def chat_api() -> Iterator[respx.MockRouter]:
    """A API do chat falsa: responde 204 ao registro do catálogo, e cada teste troca o que precisar."""
    with respx.mock(base_url=CHAT_API_URL, assert_all_called=False) as router:
        router.put("/v1/bot/catalogo", name="catalogo").mock(return_value=httpx.Response(204))
        yield router
