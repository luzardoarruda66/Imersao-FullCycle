"""Cliente das rotas de bot da API do chat, com o Bearer do `BOT_TOKEN` (spec da F1-08, "Contrato")."""

from collections.abc import Sequence
from typing import Literal

import httpx
from pydantic import BaseModel

# Tempo limite das rotas de bot (spec da F1-08, "Valores de regra novos").
BOT_ROUTE_TIMEOUT_S = 5.0
# Cópia do `tamanho da mensagem` da API do chat (LLD, "Valores e configuração"): projetos independentes.
MESSAGE_TEXT_MAX = 4000

# O desfecho que a rota da resposta aceita.
DesfechoDaResposta = Literal["respondido", "falhou"]


class CatalogEntry(BaseModel):
    """Um agente do catálogo, no formato do corpo de `PUT /v1/bot/catalogo`."""

    id: str
    nome: str
    usuario: str
    descricao: str


class ChatApiError(Exception):
    """Resposta fora de 2xx; `code` é o código do corpo de erro (LLD, "Erros"), quando houver."""

    def __init__(self, status: int, code: str | None) -> None:
        super().__init__(f"API do chat respondeu {status}{f' {code}' if code else ''}")
        self.status = status
        self.code = code


class ChatApiClient:
    def __init__(self, base_url: str, bot_token: str) -> None:
        self._http = httpx.AsyncClient(
            base_url=base_url,
            headers={"Authorization": f"Bearer {bot_token}"},
            timeout=BOT_ROUTE_TIMEOUT_S,
        )

    async def register_catalog(self, entries: Sequence[CatalogEntry]) -> None:
        response = await self._http.put("/v1/bot/catalogo", json={"agentes": [entry.model_dump() for entry in entries]})
        if not response.is_success:
            raise ChatApiError(response.status_code, _error_code(response))

    async def post_reply(self, request_id: str, texto: str, desfecho: DesfechoDaResposta) -> None:
        """Grava a resposta do bot ao pedido; o 409 `pedido_encerrado` diz que o pedido já fechou."""
        response = await self._http.post(
            f"/v1/bot/pedidos/{request_id}/resposta", json={"texto": texto, "desfecho": desfecho}
        )
        if not response.is_success:
            raise ChatApiError(response.status_code, _error_code(response))

    async def aclose(self) -> None:
        await self._http.aclose()


def _error_code(response: httpx.Response) -> str | None:
    try:
        code = response.json()["error"]["code"]
    except ValueError, KeyError, TypeError:
        return None
    return code if isinstance(code, str) else None
