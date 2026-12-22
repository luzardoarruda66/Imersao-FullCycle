import time

from fastapi.testclient import TestClient

from agents_service.main import create_app


def test_health_responde_ok_depois_do_registro() -> None:
    with TestClient(create_app()) as client:
        deadline = time.monotonic() + 5
        response = client.get("/health")
        while response.status_code != 200 and time.monotonic() < deadline:
            time.sleep(0.01)
            response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
