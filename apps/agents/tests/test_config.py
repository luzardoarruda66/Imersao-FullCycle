import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from agents_service.config import get_settings
from agents_service.main import create_app


def test_subida_falha_sem_variavel_obrigatoria(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CHAT_API_URL")
    get_settings.cache_clear()

    with pytest.raises(ValidationError, match="chat_api_url"), TestClient(create_app()):
        pass
