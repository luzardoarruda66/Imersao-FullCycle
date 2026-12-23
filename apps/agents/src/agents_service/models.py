"""O modelo dos agentes: o `LiteLlm` do provedor, ou o modelo falso `teste/eco` (LLD, "Provedor do modelo")."""

import asyncio
from collections.abc import AsyncGenerator, Awaitable, Callable

import litellm
from google.adk.models.base_llm import BaseLlm
from google.adk.models.lite_llm import LiteLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types

from agents_service.config import FAKE_MODEL, Settings

# Sem isto, o LiteLLM imprime avisos no stdout a cada erro do provedor, fora do log.
litellm.suppress_debug_info = True

# Teto de tokens de saída do pedido comum (spec da F1-08, "Valores de regra novos").
MAX_OUTPUT_TOKENS = 500
# O raciocínio sai do mesmo teto de tokens de saída e, ligado, pode gastá-lo antes da resposta. O LiteLLM traduz o valor
# para cada provedor.
REASONING_EFFORT = "none"
# Tempo limite da chamada ao modelo (spec da F1-08).
MODEL_TIMEOUT_S = 20.0
# O que o `teste/eco` responde, sempre.
ECHO_REPLY = "Olá! Sou o Assistente, em modo de teste."
# O pedido com a marca faz o `teste/eco` demorar, para o teste de navegador agir com o pedido aberto. Abaixo de
# `MODEL_TIMEOUT_S`.
ECHO_SLOW_MARKER = "#lento"
ECHO_SLOW_S = 6.0


class EchoLlm(BaseLlm):
    """Responde sempre `ECHO_REPLY`, com uso zero, sem chamar provedor. Só com `AGENTS_ENV=test`."""

    model: str = FAKE_MODEL
    # Trocado nos testes.
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse]:
        if ECHO_SLOW_MARKER in _last_user_text(llm_request):
            await self.sleep(ECHO_SLOW_S)
        yield LlmResponse(
            content=types.Content(role="model", parts=[types.Part(text=ECHO_REPLY)]),
            usage_metadata=types.GenerateContentResponseUsageMetadata(
                prompt_token_count=0, candidates_token_count=0, total_token_count=0
            ),
        )


def _last_user_text(llm_request: LlmRequest) -> str:
    for content in reversed(llm_request.contents):
        if content.role == "user":
            return "".join(part.text or "" for part in content.parts or [])
    return ""


def build_model(settings: Settings) -> BaseLlm:
    if settings.model == FAKE_MODEL:
        return EchoLlm()
    # O `Settings` garante a chave com um modelo real; ela vai ao LiteLLM daqui, nunca pela variável do provedor.
    assert settings.model_api_key is not None
    return LiteLlm(
        model=settings.model,
        api_key=settings.model_api_key.get_secret_value(),
        timeout=MODEL_TIMEOUT_S,
        num_retries=0,
        reasoning_effort=REASONING_EFFORT,
        # O modelo que não raciocina recusaria o parâmetro: o LiteLLM o retira.
        drop_params=True,
    )


class UnknownPrice(Exception):
    """O LiteLLM não conhece o preço do modelo: o teto não pode ser conferido."""


def request_cost(model_name: str, prompt_tokens: int, completion_tokens: int) -> float:
    """Custo em US$ dos tokens de entrada e de saída, pelo `cost_per_token` do LiteLLM."""
    if model_name == FAKE_MODEL:
        return 0.0
    try:
        prompt_cost, completion_cost = litellm.cost_per_token(
            model=model_name, prompt_tokens=prompt_tokens, completion_tokens=completion_tokens
        )
    except Exception as error:
        raise UnknownPrice(model_name) from error
    return float(prompt_cost) + float(completion_cost)
