"""Credencial de serviço: o BFF chama as rotas com `Authorization: Bearer <SERVICE_TOKEN>` (spec da F1-08)."""

import hashlib
import hmac
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from agents_service.errors import AppError

_bearer = HTTPBearer(auto_error=False, scheme_name="servico")


def token_digest(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


async def require_service(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> None:
    """Compara os SHA-256 em tempo constante, para o tempo não depender do tamanho do que chegou."""
    expected: bytes = request.app.state.service_token_digest
    received = token_digest(credentials.credentials) if credentials else b""
    if not credentials or not hmac.compare_digest(received, expected):
        raise AppError("credencial_invalida", 401, "Credencial inválida.")
