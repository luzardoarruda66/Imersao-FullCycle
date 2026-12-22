"""Logs do serviço: JSON da biblioteca padrão, uma linha por registro, sem conteúdo de mensagens (LLD, "Logs")."""

import json
import logging
import sys
import traceback
import warnings
from datetime import UTC, datetime
from typing import Any, TextIO

# Bibliotecas que registram a exceção, o corpo ou a URL da chamada ao modelo, onde pode haver o texto do pedido, o da
# resposta ou a chave. Ficam mudas: a falha sai no log do atendimento, só com o tipo da exceção.
SILENCED_LOGGERS = (
    "google_adk",
    "google.adk",
    "google_genai",
    "LiteLLM",
    "LiteLLM Proxy",
    "LiteLLM Router",
    "openai",
    "httpx",
    "httpcore",
)
# Registram qualquer exceção não tratada do processo, com a mensagem dela: fica só o tipo.
TYPE_ONLY_LOGGERS = ("asyncio", "uvicorn.error")

_RECORD_ATTRIBUTES = frozenset(logging.makeLogRecord({}).__dict__) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        line: dict[str, Any] = {
            "momento": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "nivel": record.levelname.lower(),
            "logger": record.name,
            "mensagem": record.getMessage(),
        }
        line.update((key, value) for key, value in record.__dict__.items() if key not in _RECORD_ATTRIBUTES)
        if record.exc_info and record.exc_info[0] is not None:
            # Sem a mensagem da exceção, que pode trazer conteúdo.
            line["excecao"] = record.exc_info[0].__name__
            line["pilha"] = [
                f"{frame.filename}:{frame.lineno} {frame.name}" for frame in traceback.extract_tb(record.exc_info[2])
            ]
        return json.dumps(line, ensure_ascii=False, default=str)


class _ServiceHandler(logging.StreamHandler[TextIO]):
    """O handler deste módulo, para `configure_logging` reconhecer o que ela mesma pôs."""


def _keep_only_exception_type(record: logging.LogRecord) -> bool:
    if record.exc_info and record.exc_info[0] is not None:
        # A mensagem do asyncio traz o `repr` da tarefa, com o da exceção.
        record.msg, record.args = f"Exceção não tratada: {record.exc_info[0].__name__}", ()
        record.exc_info = record.exc_text = None
    return True


def configure_logging(stream: TextIO | None = None, level: int = logging.INFO) -> None:
    """Liga o log do serviço em `stream` (padrão: stdout) e cala as bibliotecas. Chamar de novo troca o destino."""
    service = logging.getLogger("agents_service")
    for handler in list(service.handlers):
        if isinstance(handler, _ServiceHandler):
            service.removeHandler(handler)
    handler = _ServiceHandler(stream or sys.stdout)
    handler.setFormatter(JsonFormatter())
    service.addHandler(handler)
    service.setLevel(level)

    for name in SILENCED_LOGGERS:
        logging.getLogger(name).setLevel(logging.CRITICAL + 1)
    for name in TYPE_ONLY_LOGGERS:
        # `addFilter` não repete o mesmo filtro.
        logging.getLogger(name).addFilter(_keep_only_exception_type)
    # O aviso do Pydantic ao serializar a resposta do LiteLLM traz o valor, com o texto.
    warnings.filterwarnings("ignore", message="Pydantic serializer warnings")
