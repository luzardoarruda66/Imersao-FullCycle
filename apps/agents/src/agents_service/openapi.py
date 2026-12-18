"""Regrava o snapshot `openapi.json` a partir do código (`uv run openapi`)."""

import json
from pathlib import Path

from agents_service.main import create_app

SNAPSHOT = Path(__file__).resolve().parents[2] / "openapi.json"


def render() -> str:
    return json.dumps(create_app().openapi(), indent=2, ensure_ascii=False) + "\n"


def main() -> None:
    SNAPSHOT.write_text(render(), encoding="utf-8")
