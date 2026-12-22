import asyncio
import io
import json
import logging
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest

from agents_service.config import Settings
from agents_service.logs import configure_logging
from agents_service.models import build_model
from tests.support import attendant, pedido

CHAVE = "sk-segredo-da-chave"
SEGREDOS = ("segredo-do-pedido", "segredo-da-resposta", "segredo-da-chave")


def test_a_linha_sai_em_json_com_os_campos_do_extra() -> None:
    stream = io.StringIO()
    configure_logging(stream)

    logging.getLogger("agents_service.teste").info("Fim do %s", "pedido\nção", extra={"pedido_id": "p1", "custo": 0.1})

    [text] = stream.getvalue().splitlines()
    line = json.loads(text)
    assert line.pop("momento").endswith("+00:00")
    assert line == {
        "nivel": "info",
        "logger": "agents_service.teste",
        "mensagem": "Fim do pedido\nção",
        "pedido_id": "p1",
        "custo": 0.1,
    }


def test_configurar_duas_vezes_nao_duplica_a_linha() -> None:
    first, second = io.StringIO(), io.StringIO()
    configure_logging(first)
    configure_logging(second)

    logging.getLogger("agents_service").info("uma vez")

    assert first.getvalue() == ""
    assert len(second.getvalue().splitlines()) == 1


def test_a_excecao_sai_com_o_tipo_e_a_pilha_sem_a_mensagem() -> None:
    stream = io.StringIO()
    configure_logging(stream)

    try:
        raise RuntimeError("segredo-do-pedido")
    except RuntimeError:
        logging.getLogger("agents_service").exception("Exceção inesperada")

    line = json.loads(stream.getvalue())
    assert line["excecao"] == "RuntimeError"
    assert "test_logs.py" in line["pilha"][0]
    assert "segredo" not in stream.getvalue()


@pytest.mark.parametrize("name", ["asyncio", "uvicorn.error"])
def test_excecao_nao_tratada_sai_so_com_o_tipo(caplog: pytest.LogCaptureFixture, name: str) -> None:
    configure_logging()

    error = RuntimeError("segredo-do-pedido")
    logging.getLogger(name).error("Task exception was never retrieved: %r", error, exc_info=error)

    assert "Exceção não tratada: RuntimeError" in caplog.text
    assert "segredo" not in caplog.text


@pytest.fixture
def echoing_provider() -> Iterator[tuple[str, list[str]]]:
    """Um provedor que recusa a chamada e devolve no erro o corpo e a credencial que recebeu."""
    received: list[str] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            body = self.rfile.read(int(self.headers["Content-Length"])).decode()
            received.append(f"{body} {self.headers['Authorization']}")
            message = f"recusado: {received[-1]} segredo-da-resposta"
            payload = json.dumps({"error": {"message": message, "type": "x", "code": "x"}}).encode()
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/v1", received
    server.shutdown()
    server.server_close()


async def test_o_provedor_que_ecoa_o_corpo_no_erro_nao_vaza_em_nenhum_logger(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
    echoing_provider: tuple[str, list[str]],
) -> None:
    url, received = echoing_provider
    monkeypatch.setenv("AGENTS_ENV", "development")
    monkeypatch.setenv("MODEL", "openai/modelo-de-teste")
    monkeypatch.setenv("MODEL_API_KEY", CHAVE)
    monkeypatch.setenv("OPENAI_API_BASE", url)
    model = build_model(Settings())  # type: ignore[call-arg]
    configure_logging()
    # O nível mais falante na raiz: só o que `configure_logging` calou pode ficar de fora.
    caplog.set_level(logging.DEBUG)

    async with attendant(model) as (service, _):
        outcome = await service.attend(pedido())
        # As tarefas de log do LiteLLM rodam depois da chamada.
        await asyncio.sleep(0.1)

    # O provedor recebeu mesmo o texto e a chave.
    [sent] = received
    assert "segredo-do-pedido" in sent
    assert CHAVE in sent
    assert outcome.motivo == "erro_modelo"
    output = "".join(capfd.readouterr())
    formatted = "\n".join(f"{logging.Formatter().format(record)} {record.__dict__}" for record in caplog.records)
    for secret in SEGREDOS:
        assert secret not in formatted
        assert secret not in output
    lines = [json.loads(line) for line in output.splitlines()]
    assert [line["mensagem"] for line in lines] == [
        "Falha do modelo: BadRequestError",
        "Fim do pedido ao agente: falhou",
    ]
