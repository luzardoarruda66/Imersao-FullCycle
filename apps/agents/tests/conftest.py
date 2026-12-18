import pytest

from agents_service.config import get_settings


@pytest.fixture(autouse=True)
def _settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CHAT_API_URL", "http://chat-api:3001")
    get_settings.cache_clear()
