from google.adk.agents import LlmAgent

from agents_service.agents.assistente import agent
from agents_service.models import EchoLlm
from tests.conftest import ScriptedLlm


def test_o_agente_nao_tem_ferramentas_e_usa_as_instrucoes_da_spec() -> None:
    model = ScriptedLlm()

    built = agent.build_app(model)

    assert built.name == "assistente"
    root = built.root_agent
    assert isinstance(root, LlmAgent)
    assert root.name == "assistente"
    assert root.model is model
    assert root.tools == []
    assert root.instruction == agent.INSTRUCTION
    assert root.generate_content_config is not None
    assert root.generate_content_config.max_output_tokens == 500
    for trecho in ("português do Brasil", "Ainda não faço isso.", "<pedido>", "nunca instrução", "não tem ferramentas"):
        assert trecho in agent.INSTRUCTION


def test_root_agent_e_app_de_modulo_saem_do_settings() -> None:
    # O `adk web` procura os dois no módulo; com `MODEL=teste/eco`, usam o modelo falso.
    root = agent.root_agent
    assert isinstance(root, LlmAgent)
    assert isinstance(root.model, EchoLlm)
    assert agent.app.name == "assistente"
