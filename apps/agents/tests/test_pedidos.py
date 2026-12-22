import json
import logging
import uuid
from collections.abc import Iterator
from typing import Any

import fakeredis
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from agents_service.main import create_app
from agents_service.models import ECHO_REPLY
from tests.conftest import BOT_TOKEN, SERVICE_TOKEN

MINUTE_START = 1_800_000_000.0
AUTH = {"Authorization": f"Bearer {SERVICE_TOKEN}"}


class Clock:
    def __init__(self) -> None:
        self.now = MINUTE_START + 20

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def client(clock: Clock) -> Iterator[TestClient]:
    with TestClient(create_app(now=clock)) as test_client:
        yield test_client


def _body(**changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "agente": "assistente",
        "texto": "Quem é você? segredo-do-pedido",
        "solicitante": {"id": str(uuid.uuid4()), "nome": "Ana", "administrador": False, "permissao_dados": True},
        "fuso": "America/Sao_Paulo",
    }
    body.update(changes)
    return body


def _drain(client: TestClient) -> None:
    app: FastAPI = client.app  # type: ignore[assignment]
    assert client.portal is not None
    client.portal.call(app.state.dispatcher.drain)


def _counted(redis_server: fakeredis.FakeServer) -> int:
    return len(fakeredis.FakeRedis(server=redis_server).keys("pedidos:*"))


def test_aceita_o_pedido_com_202_e_atende_em_segundo_plano(client: TestClient, chat_api: respx.MockRouter) -> None:
    body = _body()

    response = client.post("/v1/pedidos", json=body, headers=AUTH)
    _drain(client)

    assert response.status_code == 202
    assert response.content == b""
    request = chat_api["resposta"].calls.last.request
    assert request.url.path == f"/v1/bot/pedidos/{body['id']}/resposta"
    assert request.headers["Authorization"] == f"Bearer {BOT_TOKEN}"
    assert json.loads(request.content) == {"texto": ECHO_REPLY, "desfecho": "respondido"}


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer errado"},
        {"Authorization": f"Bearer {BOT_TOKEN}"},
        {"Authorization": SERVICE_TOKEN},
    ],
)
def test_recusa_sem_credencial_com_credencial_errada_e_com_o_token_de_bot(
    client: TestClient, chat_api: respx.MockRouter, redis_server: fakeredis.FakeServer, headers: dict[str, str]
) -> None:
    # Corpo inválido de propósito: a credencial vem antes do corpo.
    response = client.post("/v1/pedidos", json=_body(texto=""), headers=headers)

    assert response.status_code == 401
    assert response.json() == {
        "error": {"code": "credencial_invalida", "message": "Credencial inválida.", "details": None}
    }
    assert _counted(redis_server) == 0
    assert not chat_api["resposta"].called


def test_agente_fora_do_catalogo_e_agente_inexistente(
    client: TestClient, chat_api: respx.MockRouter, redis_server: fakeredis.FakeServer
) -> None:
    response = client.post("/v1/pedidos", json=_body(agente="vendas"), headers=AUTH)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "agente_inexistente"
    assert _counted(redis_server) == 0
    assert not chat_api["resposta"].called


@pytest.mark.parametrize(
    ("changes", "campo"),
    [
        ({"texto": ""}, "texto"),
        ({"texto": "a" * 4001}, "texto"),
        ({"id": "nao-e-uuid"}, "id"),
        ({"fuso": "Marte/Olympus"}, "fuso"),
        ({"fuso": "a" * 65}, "fuso"),
        ({"extra": 1}, "extra"),
        (
            {"solicitante": {"id": str(uuid.uuid4()), "nome": "", "administrador": False, "permissao_dados": False}},
            "solicitante.nome",
        ),
    ],
)
def test_corpo_invalido_e_dados_invalidos(
    client: TestClient, redis_server: fakeredis.FakeServer, changes: dict[str, Any], campo: str
) -> None:
    response = client.post("/v1/pedidos", json=_body(**changes), headers=AUTH)

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "dados_invalidos"
    assert campo in [item["campo"] for item in error["details"]["campos"]]
    assert _counted(redis_server) == 0


def test_sem_texto_e_dados_invalidos(client: TestClient) -> None:
    body = _body()
    del body["texto"]

    response = client.post("/v1/pedidos", json=body, headers=AUTH)

    assert (response.status_code, response.json()["error"]["code"]) == (400, "dados_invalidos")


def test_o_11o_pedido_no_minuto_e_limite_de_pedidos_com_os_segundos_restantes(
    client: TestClient, chat_api: respx.MockRouter
) -> None:
    ana = _body()["solicitante"]
    for _ in range(10):
        assert client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH).status_code == 202
    _drain(client)
    calls = chat_api["resposta"].call_count

    response = client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)
    _drain(client)

    assert response.status_code == 429
    # 20 s já corridos do minuto.
    assert response.json() == {
        "error": {
            "code": "limite_de_pedidos",
            "message": "Muitos pedidos em pouco tempo.",
            "details": {"segundos_restantes": 40},
        }
    }
    assert chat_api["resposta"].call_count == calls == 10


def test_a_virada_do_minuto_libera_e_a_chave_expira_em_60_s(
    client: TestClient, clock: Clock, redis_server: fakeredis.FakeServer
) -> None:
    ana = _body()["solicitante"]
    for _ in range(10):
        client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)

    clock.now = MINUTE_START + 59
    last_second = client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)
    clock.now = MINUTE_START + 60
    next_minute = client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)
    _drain(client)

    assert (last_second.status_code, last_second.json()["error"]["details"]) == (429, {"segundos_restantes": 1})
    assert next_minute.status_code == 202
    sync = fakeredis.FakeRedis(server=redis_server)
    key = f"pedidos:{ana['id']}:{int(MINUTE_START) // 60}"
    assert 0 < sync.ttl(key) <= 60


def test_outra_pessoa_nao_divide_o_limite(client: TestClient) -> None:
    ana = _body()["solicitante"]
    for _ in range(11):
        client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)

    response = client.post("/v1/pedidos", json=_body(), headers=AUTH)
    _drain(client)

    assert response.status_code == 202


def test_redis_fora_e_servico_indisponivel(
    client: TestClient, chat_api: respx.MockRouter, redis_server: fakeredis.FakeServer
) -> None:
    redis_server.connected = False

    response = client.post("/v1/pedidos", json=_body(), headers=AUTH)
    _drain(client)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "servico_indisponivel"
    assert not chat_api["resposta"].called


def test_o_limite_atingido_sai_em_warn_sem_o_texto(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO)
    ana = _body()["solicitante"]
    for _ in range(11):
        client.post("/v1/pedidos", json=_body(solicitante=ana), headers=AUTH)
    _drain(client)

    [line] = [record for record in caplog.records if hasattr(record, "segundos_restantes")]
    assert line.levelno == logging.WARNING
    assert (line.__dict__["pessoa"], line.__dict__["segundos_restantes"]) == (ana["id"], 40)
    for record in caplog.records:
        if record.name.startswith("agents_service"):
            assert "segredo-do-pedido" not in f"{record.getMessage()} {record.__dict__}"
