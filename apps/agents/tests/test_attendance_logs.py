import logging

import httpx
import pytest
import respx

from agents_service.attendance import REPLY_ATTEMPTS
from agents_service.logs import configure_logging
from tests.conftest import ScriptedLlm
from tests.support import TEXTO_DO_PEDIDO, attendant, pedido

RESPOSTA = "Olá! segredo-da-resposta"


@pytest.fixture(autouse=True)
def _service_logging() -> None:
    configure_logging()


def _end_lines(caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    return [record for record in caplog.records if hasattr(record, "desfecho")]


def _assert_no_text(caplog: pytest.LogCaptureFixture) -> None:
    # De todos os loggers, inclusive os do ADK e do LiteLLM.
    for record in caplog.records:
        rendered = f"{record.getMessage()} {record.__dict__}"
        assert TEXTO_DO_PEDIDO not in rendered
        assert "segredo-do-pedido" not in rendered
        assert "segredo-da-resposta" not in rendered


async def test_o_fim_do_pedido_registra_desfecho_duracao_e_custo_sem_texto(
    chat_api: respx.MockRouter, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)
    item = pedido()

    async with attendant(ScriptedLlm(reply=RESPOSTA), cost_of=lambda *_: 0.0042) as (service, _):
        await service.attend(item)

    [line] = _end_lines(caplog)
    assert line.levelno == logging.INFO
    assert line.__dict__["pedido_id"] == str(item.id)
    assert line.__dict__["agente"] == "assistente"
    assert line.__dict__["desfecho"] == "respondido"
    assert line.__dict__["custo_usd"] == 0.0042
    assert isinstance(line.__dict__["duracao_ms"], int)
    assert line.__dict__["duracao_ms"] >= 0
    assert "motivo" not in line.__dict__
    _assert_no_text(caplog)


@pytest.mark.parametrize(
    ("model", "cost", "motivo", "level"),
    [
        (ScriptedLlm(reply=RESPOSTA), 0.02, "teto", logging.WARNING),
        (ScriptedLlm(error=RuntimeError("segredo-da-resposta")), 0.001, "erro_modelo", logging.ERROR),
        (ScriptedLlm(reply=RESPOSTA, delay_s=1), 0.001, "tempo_esgotado", logging.ERROR),
        (ScriptedLlm(reply=""), 0.001, "resposta_vazia", logging.INFO),
    ],
)
async def test_teto_em_warn_e_falha_do_modelo_em_error(
    chat_api: respx.MockRouter,
    caplog: pytest.LogCaptureFixture,
    model: ScriptedLlm,
    cost: float,
    motivo: str,
    level: int,
) -> None:
    caplog.set_level(logging.INFO)

    async with attendant(model, cost_of=lambda *_: cost, model_timeout_s=0.05) as (service, _):
        await service.attend(pedido())

    [line] = _end_lines(caplog)
    assert (line.__dict__["desfecho"], line.__dict__["motivo"], line.levelno) == ("falhou", motivo, level)
    _assert_no_text(caplog)


@pytest.mark.parametrize(
    ("response", "desfecho", "level"),
    [
        (
            httpx.Response(409, json={"error": {"code": "pedido_encerrado", "message": "x", "details": None}}),
            "descartado",
            logging.INFO,
        ),
        (httpx.Response(500), "nao_gravado", logging.ERROR),
        (httpx.ConnectError("fora do ar"), "nao_gravado", logging.ERROR),
    ],
)
async def test_pedido_encerrado_vira_descartado_e_erro_da_api_vira_nao_gravado(
    chat_api: respx.MockRouter,
    caplog: pytest.LogCaptureFixture,
    response: httpx.Response | Exception,
    desfecho: str,
    level: int,
) -> None:
    caplog.set_level(logging.INFO)
    chat_api["resposta"].mock(side_effect=[response] * REPLY_ATTEMPTS)

    async with attendant(ScriptedLlm(reply=RESPOSTA)) as (service, _):
        await service.attend(pedido())

    [line] = _end_lines(caplog)
    assert (line.__dict__["desfecho"], line.levelno) == (desfecho, level)
    _assert_no_text(caplog)
