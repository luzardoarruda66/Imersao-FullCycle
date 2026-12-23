import asyncio
import json
import logging
from typing import Any

import httpx
import pytest
import respx
from google.genai import types

from agents_service.agents.assistente.agent import INSTRUCTION
from agents_service.attendance import COST_CEILING_USD, FAILED_REPLY, REPLY_ATTEMPTS, Dispatcher
from agents_service.chat_api import MESSAGE_TEXT_MAX
from agents_service.models import ECHO_REPLY, EchoLlm, UnknownPrice, request_cost
from tests.conftest import BOT_TOKEN, ScriptedLlm
from tests.support import TEXTO_DO_PEDIDO, attendant, pedido


def _reply(chat_api: respx.MockRouter) -> tuple[str, dict[str, str]]:
    request = chat_api["resposta"].calls.last.request
    assert request.headers["Authorization"] == f"Bearer {BOT_TOKEN}"
    return request.url.path, json.loads(request.content)


async def test_responde_com_uma_chamada_500_tokens_e_so_o_nome_e_o_texto(chat_api: respx.MockRouter) -> None:
    model = ScriptedLlm(reply="Olá, Ana! Sou o Assistente.")
    item = pedido()

    async with attendant(model) as (service, _):
        outcome = await service.attend(item)

    assert len(model.requests) == 1
    request = model.requests[0]
    assert request.config.max_output_tokens == 500
    assert INSTRUCTION in str(request.config.system_instruction)
    assert request.contents == [
        types.Content(role="user", parts=[types.Part(text=f"Ana pediu:\n<pedido>\n{TEXTO_DO_PEDIDO}\n</pedido>")])
    ]
    assert not request.config.tools
    assert _reply(chat_api) == (
        f"/v1/bot/pedidos/{item.id}/resposta",
        {"texto": "Olá, Ana! Sou o Assistente.", "desfecho": "respondido"},
    )
    assert (outcome.desfecho, outcome.motivo, outcome.custo_usd) == ("respondido", None, 0.001)


async def test_a_sessao_do_pedido_e_descartada(chat_api: respx.MockRouter) -> None:
    item = pedido()

    async with attendant(ScriptedLlm()) as (service, runner):
        await service.attend(item)
        session = await runner.session_service.get_session(
            app_name="assistente", user_id=str(item.solicitante.id), session_id=str(item.id)
        )

    assert session is None


async def test_a_sessao_e_descartada_tambem_na_falha(chat_api: respx.MockRouter) -> None:
    item = pedido()

    async with attendant(ScriptedLlm(error=RuntimeError("provedor fora"))) as (service, runner):
        await service.attend(item)
        session = await runner.session_service.get_session(
            app_name="assistente", user_id=str(item.solicitante.id), session_id=str(item.id)
        )

    assert session is None


async def test_erro_do_modelo_grava_nao_consegui(chat_api: respx.MockRouter) -> None:
    async with attendant(ScriptedLlm(error=RuntimeError("segredo-da-resposta"))) as (service, _):
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.desfecho, outcome.motivo) == ("falhou", "erro_modelo")


async def test_tempo_esgotado_grava_nao_consegui(chat_api: respx.MockRouter) -> None:
    async with attendant(ScriptedLlm(delay_s=1), model_timeout_s=0.05) as (service, _):
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.desfecho, outcome.motivo) == ("falhou", "tempo_esgotado")


@pytest.mark.parametrize("reply", ["", "   \n "])
async def test_resposta_vazia_grava_nao_consegui(chat_api: respx.MockRouter, reply: str) -> None:
    async with attendant(ScriptedLlm(reply=reply)) as (service, _):
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.desfecho, outcome.motivo) == ("falhou", "resposta_vazia")


async def test_custo_acima_do_teto_ou_desconhecido_grava_nao_consegui(chat_api: respx.MockRouter) -> None:
    def unknown(name: str, prompt: int, completion: int) -> float:
        raise UnknownPrice(name)

    assert COST_CEILING_USD == 0.01
    async with attendant(ScriptedLlm(reply="cara"), cost_of=lambda *_: 0.0101) as (service, _):
        acima = await service.attend(pedido())
    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}

    async with attendant(ScriptedLlm(reply="sem preço"), cost_of=unknown) as (service, _):
        desconhecido = await service.attend(pedido())
    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}

    async with attendant(ScriptedLlm(reply="no teto"), cost_of=lambda *_: 0.01) as (service, _):
        no_teto = await service.attend(pedido())
    assert _reply(chat_api)[1] == {"texto": "no teto", "desfecho": "respondido"}

    assert (acima.motivo, acima.custo_usd) == ("teto", 0.0101)
    assert (desconhecido.motivo, desconhecido.custo_usd) == ("teto", None)
    assert no_teto.desfecho == "respondido"


async def test_o_custo_sai_dos_tokens_informados_pelo_modelo(chat_api: respx.MockRouter) -> None:
    seen: list[tuple[str, int, int]] = []

    def cost_of(name: str, prompt: int, completion: int) -> float:
        seen.append((name, prompt, completion))
        return 0.002

    async with attendant(ScriptedLlm(prompt_tokens=321, completion_tokens=45), cost_of=cost_of) as (service, _):
        await service.attend(pedido())

    assert seen == [("teste/roteirizado", 321, 45)]


async def test_resposta_acima_do_tamanho_da_mensagem_e_cortada(chat_api: respx.MockRouter) -> None:
    async with attendant(ScriptedLlm(reply="a" * (MESSAGE_TEXT_MAX + 10))) as (service, _):
        await service.attend(pedido())

    assert _reply(chat_api)[1]["texto"] == "a" * MESSAGE_TEXT_MAX


async def test_teste_eco_responde_sempre_o_mesmo_texto(chat_api: respx.MockRouter) -> None:
    async with attendant(EchoLlm(), model_name="teste/eco", cost_of=request_cost) as (service, _):
        first = await service.attend(pedido(texto="Quem é você?"))
        first_body = _reply(chat_api)[1]
        second = await service.attend(pedido(texto="Resuma o canal"))

    assert first_body == _reply(chat_api)[1] == {"texto": ECHO_REPLY, "desfecho": "respondido"}
    assert first.custo_usd == second.custo_usd == 0


@pytest.mark.parametrize(
    ("model", "desfecho_enviado"),
    [
        (ScriptedLlm(reply="Olá! segredo-da-resposta"), "respondido"),
        (ScriptedLlm(error=RuntimeError("segredo-da-resposta")), "falhou"),
    ],
)
async def test_resposta_e_nao_consegui_depois_da_desconexao_sao_descartados_sem_nova_tentativa(
    chat_api: respx.MockRouter, caplog: pytest.LogCaptureFixture, model: ScriptedLlm, desfecho_enviado: str
) -> None:
    caplog.set_level(logging.INFO)
    encerrado = {"error": {"code": "pedido_encerrado", "message": "Este pedido já foi encerrado.", "details": None}}
    chat_api["resposta"].mock(return_value=httpx.Response(409, json=encerrado))

    async with attendant(model) as (service, _):
        outcome = await service.attend(pedido())

    assert chat_api["resposta"].call_count == 1
    assert _reply(chat_api)[1]["desfecho"] == desfecho_enviado
    assert outcome.desfecho == "descartado"
    [line] = [record for record in caplog.records if hasattr(record, "desfecho")]
    assert (line.__dict__["desfecho"], line.levelno) == ("descartado", logging.INFO)
    for record in (record for record in caplog.records if record.name.startswith("agents_service")):
        rendered = f"{record.getMessage()} {record.__dict__}"
        assert "segredo-do-pedido" not in rendered
        assert "segredo-da-resposta" not in rendered


@pytest.mark.parametrize(
    "end",
    [
        {"finish_reason": types.FinishReason.MAX_TOKENS},
        {"finish_reason": types.FinishReason.SAFETY},
        {"error_code": "MAX_TOKENS"},
    ],
)
async def test_resposta_cortada_grava_nao_consegui(chat_api: respx.MockRouter, end: dict[str, Any]) -> None:
    async with attendant(ScriptedLlm(reply="Olá, sou o Assis", **end)) as (service, _):
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.desfecho, outcome.motivo, outcome.custo_usd) == ("falhou", "erro_modelo", 0.001)


@pytest.mark.parametrize("usage", [{"usage": False}, {"prompt_tokens": 0, "completion_tokens": 0}])
async def test_sem_o_uso_do_modelo_real_conta_como_teto(chat_api: respx.MockRouter, usage: dict[str, Any]) -> None:
    async with attendant(ScriptedLlm(**usage)) as (service, _):
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.motivo, outcome.custo_usd) == ("teto", None)


async def test_falha_ao_criar_a_sessao_grava_nao_consegui(
    chat_api: respx.MockRouter, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    async def broken(**_: Any) -> None:
        raise RuntimeError("sessões fora")

    async with attendant(ScriptedLlm()) as (service, runner):
        monkeypatch.setattr(runner.session_service, "create_session", broken)
        outcome = await service.attend(pedido())

    assert _reply(chat_api)[1] == {"texto": FAILED_REPLY, "desfecho": "falhou"}
    assert (outcome.desfecho, outcome.motivo) == ("falhou", "erro_modelo")
    assert len([record for record in caplog.records if hasattr(record, "desfecho")]) == 1


async def test_pedido_repetido_em_andamento_nao_atrapalha_o_primeiro(chat_api: respx.MockRouter) -> None:
    item = pedido()
    model = ScriptedLlm(delay_s=0.05)

    async with attendant(model) as (service, _):
        first = asyncio.create_task(service.attend(item))
        await asyncio.sleep(0.01)
        second = await service.attend(item)
        assert chat_api["resposta"].call_count == 0
        outcome = await first

    assert (second.desfecho, outcome.desfecho) == ("descartado", "respondido")
    assert len(model.requests) == chat_api["resposta"].call_count == 1


async def test_pedido_cancelado_na_parada_tambem_registra_o_fim(caplog: pytest.LogCaptureFixture) -> None:
    async with attendant(ScriptedLlm(delay_s=5)) as (service, _):
        task = asyncio.create_task(service.attend(pedido()))
        await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    [line] = [record for record in caplog.records if hasattr(record, "desfecho")]
    assert line.__dict__["desfecho"] == "nao_gravado"


@pytest.mark.parametrize("falha", [httpx.Response(502), httpx.ConnectError("fora"), httpx.ReadTimeout("demorou")])
async def test_falha_passageira_da_gravacao_tenta_de_novo_sem_chamar_o_modelo_outra_vez(
    chat_api: respx.MockRouter, falha: httpx.Response | Exception
) -> None:
    chat_api["resposta"].mock(side_effect=[falha, falha, httpx.Response(201, json={})])
    model = ScriptedLlm(reply="Olá!")

    async with attendant(model) as (service, _):
        outcome = await service.attend(pedido())

    assert outcome.desfecho == "respondido"
    assert len(model.requests) == 1
    bodies = [json.loads(call.request.content) for call in chat_api["resposta"].calls]
    assert bodies == [{"texto": "Olá!", "desfecho": "respondido"}] * 3


async def test_a_gravacao_desiste_depois_das_tentativas(chat_api: respx.MockRouter) -> None:
    chat_api["resposta"].mock(return_value=httpx.Response(503))

    async with attendant(ScriptedLlm()) as (service, _):
        outcome = await service.attend(pedido())

    assert outcome.desfecho == "nao_gravado"
    assert chat_api["resposta"].call_count == REPLY_ATTEMPTS == 3


async def test_erro_4xx_da_gravacao_nao_tenta_de_novo(chat_api: respx.MockRouter) -> None:
    chat_api["resposta"].mock(return_value=httpx.Response(401))

    async with attendant(ScriptedLlm()) as (service, _):
        outcome = await service.attend(pedido())

    assert outcome.desfecho == "nao_gravado"
    assert chat_api["resposta"].call_count == 1


async def test_a_parada_espera_o_atendimento_em_andamento_ate_o_prazo(chat_api: respx.MockRouter) -> None:
    async with attendant(ScriptedLlm(delay_s=0.05)) as (service, _):
        dispatcher = Dispatcher()
        dispatcher.submit(service.attend(pedido()))
        await dispatcher.stop(grace_s=5)
    assert chat_api["resposta"].call_count == 1


async def test_a_parada_cancela_o_que_passa_do_prazo(
    chat_api: respx.MockRouter, caplog: pytest.LogCaptureFixture
) -> None:
    async with attendant(ScriptedLlm(delay_s=30)) as (service, _):
        dispatcher = Dispatcher()
        dispatcher.submit(service.attend(pedido()))
        await dispatcher.stop(grace_s=0.05)

    assert chat_api["resposta"].call_count == 0
    [line] = [record for record in caplog.records if hasattr(record, "desfecho")]
    assert line.__dict__["desfecho"] == "nao_gravado"
