import time
from collections.abc import Callable

import httpx
import respx
from fastapi.testclient import TestClient

from agents_service.catalog import CATALOG
from agents_service.chat_api import ChatApiClient
from agents_service.main import create_app
from agents_service.registration import RETRY_FIRST_S, RETRY_MAX_S, Readiness, register_until_done
from tests.conftest import BOT_TOKEN, CHAT_API_URL


def _wait_until(condition: Callable[[], bool], timeout_s: float = 5) -> None:
    deadline = time.monotonic() + timeout_s
    while not condition() and time.monotonic() < deadline:
        time.sleep(0.01)


def test_registra_o_catalogo_na_subida_e_so_entao_fica_pronto(chat_api: respx.MockRouter) -> None:
    chat_api["catalogo"].mock(return_value=httpx.Response(503))

    with TestClient(create_app()) as client:
        _wait_until(lambda: chat_api["catalogo"].called)
        registrando = client.get("/health")
        assert (registrando.status_code, registrando.json()) == (503, {"status": "registrando"})

        chat_api["catalogo"].mock(return_value=httpx.Response(204))
        _wait_until(lambda: client.get("/health").status_code == 200)
        pronto = client.get("/health")

    assert (pronto.status_code, pronto.json()) == (200, {"status": "ok"})
    assert chat_api["catalogo"].calls.last.request.headers["Authorization"] == f"Bearer {BOT_TOKEN}"


async def test_tenta_de_novo_com_espera_crescente(chat_api: respx.MockRouter) -> None:
    chat_api["catalogo"].mock(
        side_effect=[
            httpx.ConnectError("recusada"),
            httpx.Response(500),
            httpx.Response(401, json={"error": {"code": "credencial_invalida", "message": "x", "details": None}}),
            httpx.Response(503),
            httpx.ReadTimeout("lenta"),
            httpx.Response(500),
            httpx.Response(500),
            httpx.Response(204),
        ]
    )
    sleeps: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    readiness = Readiness()
    client = ChatApiClient(CHAT_API_URL, BOT_TOKEN)
    try:
        await register_until_done(client, CATALOG, readiness, sleep=fake_sleep)
    finally:
        await client.aclose()

    assert (RETRY_FIRST_S, RETRY_MAX_S) == (1, 30)
    assert sleeps == [1, 2, 4, 8, 16, 30, 30]
    assert readiness.ready
    assert chat_api["catalogo"].call_count == 8
