import json

import httpx
import pytest
import respx

from agents_service.catalog import CATALOG
from agents_service.chat_api import BOT_ROUTE_TIMEOUT_S, ChatApiClient, ChatApiError
from tests.conftest import BOT_TOKEN, CHAT_API_URL


async def test_envia_o_catalogo_com_o_bearer_e_o_tempo_limite(chat_api: respx.MockRouter) -> None:
    client = ChatApiClient(CHAT_API_URL, BOT_TOKEN)
    try:
        await client.register_catalog(CATALOG)
    finally:
        await client.aclose()

    request = chat_api["catalogo"].calls.last.request
    assert request.headers["Authorization"] == f"Bearer {BOT_TOKEN}"
    assert json.loads(request.content) == {
        "agentes": [
            {
                "id": "assistente",
                "nome": "Assistente",
                "usuario": "assistente",
                "descricao": (
                    "Assistente de IA do workspace. Por enquanto, apresenta-se e diz o que faz; resumos, tarefas e "
                    "dados de vendas chegam nas próximas versões."
                ),
            }
        ]
    }
    assert request.extensions["timeout"] == dict.fromkeys(("connect", "read", "write", "pool"), BOT_ROUTE_TIMEOUT_S)
    assert BOT_ROUTE_TIMEOUT_S == 5


async def test_erro_da_api_do_chat_vira_excecao(chat_api: respx.MockRouter) -> None:
    chat_api["catalogo"].mock(
        side_effect=[
            httpx.Response(401, json={"error": {"code": "credencial_invalida", "message": "x", "details": None}}),
            httpx.Response(502, text="Bad Gateway"),
        ]
    )
    client = ChatApiClient(CHAT_API_URL, BOT_TOKEN)
    try:
        with pytest.raises(ChatApiError) as credencial:
            await client.register_catalog(CATALOG)
        with pytest.raises(ChatApiError) as gateway:
            await client.register_catalog(CATALOG)
    finally:
        await client.aclose()

    assert (credencial.value.status, credencial.value.code) == (401, "credencial_invalida")
    assert (gateway.value.status, gateway.value.code) == (502, None)
