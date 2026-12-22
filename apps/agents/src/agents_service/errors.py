"""Corpo de erro do Serviço de agentes e os handlers que traduzem as exceções nele (LLD, "Erros")."""

import logging
from typing import Any, Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

ErrorCode = Literal[
    "credencial_invalida",
    "dados_invalidos",
    "agente_inexistente",
    "limite_de_pedidos",
    "servico_indisponivel",
    "erro_interno",
]

logger = logging.getLogger(__name__)


class ErrorDetail(BaseModel):
    code: ErrorCode
    message: str
    details: dict[str, Any] | None = None


class ErrorBody(BaseModel):
    """`{ "error": { "code", "message", "details" } }`, o mesmo das outras APIs."""

    error: ErrorDetail


class AppError(Exception):
    """Erro da app, que o handler devolve com o código e o status dele."""

    def __init__(self, code: ErrorCode, status: int, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.code: ErrorCode = code
        self.status = status
        self.message = message
        self.details = details


def _body(code: ErrorCode, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return ErrorBody(error=ErrorDetail(code=code, message=message, details=details)).model_dump()


async def _app_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, AppError)
    return JSONResponse(_body(error.code, error.message, error.details), status_code=error.status)


async def _validation_error(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    campos = [
        {"campo": ".".join(str(part) for part in issue["loc"] if part != "body"), "mensagem": issue["msg"]}
        for issue in error.errors()
    ]
    return JSONResponse(_body("dados_invalidos", "Dados inválidos.", {"campos": campos}), status_code=400)


async def _unexpected_error(_: Request, error: Exception) -> JSONResponse:
    # O detalhe fica só no log.
    logger.error("Exceção inesperada na requisição", exc_info=error)
    return JSONResponse(_body("erro_interno", "Erro interno."), status_code=500)


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(Exception, _unexpected_error)
