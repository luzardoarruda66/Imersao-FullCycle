from agents_service.openapi import SNAPSHOT, render


def test_snapshot_do_openapi_esta_atualizado() -> None:
    assert SNAPSHOT.read_text(encoding="utf-8") == render(), "openapi.json velho: rode `uv run openapi`"
