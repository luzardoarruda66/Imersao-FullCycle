import json

import pytest
import respx
from google.genai import types

from agents_service.agents.assistente.agent import INSTRUCTION
from agents_service.attendance import COST_CEILING_USD, FAILED_REPLY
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
