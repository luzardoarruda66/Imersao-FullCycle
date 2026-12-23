import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from agents_service.config import Settings, get_settings
from agents_service.main import create_app


def test_subida_falha_sem_variavel_obrigatoria(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CHAT_API_URL")
    get_settings.cache_clear()

    with pytest.raises(ValidationError, match="chat_api_url"), TestClient(create_app()):
        pass


@pytest.mark.parametrize("variavel", ["REDIS_URL", "MODEL", "SERVICE_TOKEN", "BOT_TOKEN", "AGENTS_ENV"])
def test_variaveis_novas_sao_obrigatorias(monkeypatch: pytest.MonkeyPatch, variavel: str) -> None:
    monkeypatch.delenv(variavel)

    with pytest.raises(ValidationError, match=variavel.lower()):
        Settings()  # type: ignore[call-arg]


def test_teste_eco_so_com_agents_env_test(monkeypatch: pytest.MonkeyPatch) -> None:
    assert Settings().model == "teste/eco"  # type: ignore[call-arg]

    monkeypatch.setenv("AGENTS_ENV", "development")
    monkeypatch.setenv("MODEL_API_KEY", "chave-falsa")

    with pytest.raises(ValidationError, match="AGENTS_ENV"):
        Settings()  # type: ignore[call-arg]


def test_modelo_real_exige_a_chave(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AGENTS_ENV", "development")
    monkeypatch.setenv("MODEL", "gemini/gemini-2.5-flash")

    with pytest.raises(ValidationError, match="MODEL_API_KEY"):
        Settings()  # type: ignore[call-arg]

    monkeypatch.setenv("MODEL_API_KEY", "")
    with pytest.raises(ValidationError, match="MODEL_API_KEY"):
        Settings()  # type: ignore[call-arg]

    monkeypatch.setenv("MODEL_API_KEY", "chave-falsa")
    assert Settings().model == "gemini/gemini-2.5-flash"  # type: ignore[call-arg]


def test_a_chave_e_secret_str(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MODEL_API_KEY", "chave-que-nao-pode-vazar")

    settings = Settings()  # type: ignore[call-arg]

    assert settings.model_api_key is not None
    assert settings.model_api_key.get_secret_value() == "chave-que-nao-pode-vazar"
    assert "chave-que-nao-pode-vazar" not in repr(settings)
    assert settings.bot_token.get_secret_value() not in repr(settings)


@pytest.mark.parametrize("variavel", ["BOT_TOKEN", "SERVICE_TOKEN"])
def test_token_com_menos_de_32_caracteres_e_recusado(monkeypatch: pytest.MonkeyPatch, variavel: str) -> None:
    monkeypatch.setenv(variavel, "x" * 31)

    with pytest.raises(ValidationError, match=variavel.lower()):
        Settings()  # type: ignore[call-arg]
