import litellm
import pytest
from google.adk.models.lite_llm import LiteLlm
from google.adk.models.llm_request import LlmRequest
from google.genai import types

from agents_service.config import Settings
from agents_service.models import (
    ECHO_REPLY,
    ECHO_SLOW_S,
    MAX_OUTPUT_TOKENS,
    MODEL_TIMEOUT_S,
    REASONING_EFFORT,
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
    assert model._additional_args == {
        "api_key": "chave-falsa",
        "timeout": 20,
        "num_retries": 0,
        "reasoning_effort": "none",
        "drop_params": True,
    }
    assert (MODEL_TIMEOUT_S, MAX_OUTPUT_TOKENS) == (20, 500)


@pytest.mark.parametrize(
    ("model", "expected"),
    [
        ("gemini-2.5-flash", {"thinkingConfig": {"thinkingBudget": 0, "includeThoughts": False}}),
        # Não raciocina: o parâmetro sai, em vez de o LiteLLM levantar.
        ("gemini-2.0-flash", {}),
    ],
)
def test_o_raciocinio_fica_desligado_ou_o_parametro_sai(model: str, expected: dict[str, object]) -> None:
    params = litellm.get_optional_params(
        model=model, custom_llm_provider="gemini", reasoning_effort=REASONING_EFFORT, drop_params=True
    )

    assert params == expected


def test_teste_eco_vira_o_modelo_falso() -> None:
    model = build_model(Settings())  # type: ignore[call-arg]

    assert isinstance(model, EchoLlm)
    assert ECHO_REPLY


@pytest.mark.parametrize(("texto", "waits"), [("Quem é você? #lento", [ECHO_SLOW_S]), ("Quem é você?", [])])
async def test_teste_eco_com_a_marca_espera_antes_de_responder(texto: str, waits: list[float]) -> None:
    slept: list[float] = []

    async def sleep(seconds: float) -> None:
        slept.append(seconds)

    request = LlmRequest(contents=[types.Content(role="user", parts=[types.Part(text=texto)])])
    [response] = [item async for item in EchoLlm(sleep=sleep).generate_content_async(request)]

    assert slept == waits
    assert response.content is not None and response.content.parts is not None
    assert response.content.parts[0].text == ECHO_REPLY
    assert ECHO_SLOW_S < MODEL_TIMEOUT_S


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
