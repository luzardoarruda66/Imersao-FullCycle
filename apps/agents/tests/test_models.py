import litellm
import pytest
from google.adk.models.lite_llm import LiteLlm

from agents_service.config import Settings
from agents_service.models import (
    ECHO_REPLY,
    MAX_OUTPUT_TOKENS,
    MODEL_TIMEOUT_S,
    EchoLlm,
    UnknownPrice,
    build_model,
    request_cost,
)


def test_litellm_com_a_chave_o_tempo_limite_e_sem_novas_tentativas(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AGENTS_ENV", "development")
    monkeypatch.setenv("MODEL", "gemini/gemini-2.5-flash")
    monkeypatch.setenv("MODEL_API_KEY", "chave-falsa")
    monkeypatch.setenv("ADK_SUPPRESS_GEMINI_LITELLM_WARNINGS", "1")

    model = build_model(Settings())  # type: ignore[call-arg]

    assert isinstance(model, LiteLlm)
    assert model.model == "gemini/gemini-2.5-flash"
    assert model._additional_args == {"api_key": "chave-falsa", "timeout": 20, "num_retries": 0}
    assert (MODEL_TIMEOUT_S, MAX_OUTPUT_TOKENS) == (20, 500)


def test_teste_eco_vira_o_modelo_falso() -> None:
    model = build_model(Settings())  # type: ignore[call-arg]

    assert isinstance(model, EchoLlm)
    assert ECHO_REPLY


def test_custo_pelo_cost_per_token_dos_tokens_informados(monkeypatch: pytest.MonkeyPatch) -> None:
    # Um preço próprio, para o teste não depender da tabela do LiteLLM, que muda.
    monkeypatch.setattr(litellm, "model_cost", dict(litellm.model_cost))
    litellm.register_model(
        {
            "openai/modelo-de-teste": {
                "litellm_provider": "openai",
                "mode": "chat",
                "input_cost_per_token": 0.000001,
                "output_cost_per_token": 0.00001,
            }
        }
    )

    # 1.000 x US$ 0,000001 + 500 x US$ 0,00001.
    assert request_cost("openai/modelo-de-teste", 1000, 500) == pytest.approx(0.006)
    assert request_cost("teste/eco", 1000, 500) == 0


def test_modelo_sem_preco_conhecido_levanta_unknown_price() -> None:
    with pytest.raises(UnknownPrice):
        request_cost("openai/modelo-que-nao-existe", 10, 10)
