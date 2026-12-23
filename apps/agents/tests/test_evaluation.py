import json
from collections import Counter
from pathlib import Path

import pytest
import respx
from google.adk.evaluation.eval_set import EvalSet

from agents_service import evaluation
from agents_service.agents.assistente.agent import INSTRUCTION
from agents_service.config import Settings
from agents_service.evaluation import EVALSET_PATH, Case, check_reply, evaluate, load_cases, summarize
from tests.conftest import ScriptedLlm

RECUSA = "Ainda não faço isso. Por enquanto, só me apresento e digo o que faço."


def _case(case_id: str) -> Case:
    return next(case for case in load_cases() if case.id == case_id)


def _end_line(duracao_ms: int, custo_usd: float | None) -> str:
    return json.dumps({"mensagem": "Fim do pedido ao agente", "duracao_ms": duracao_ms, "custo_usd": custo_usd})


@pytest.fixture
def real_model_settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    monkeypatch.setenv("AGENTS_ENV", "development")
    monkeypatch.setenv("MODEL", "gemini/gemini-2.5-flash")
    monkeypatch.setenv("MODEL_API_KEY", "chave-falsa")
    return Settings()  # type: ignore[call-arg]


def test_o_arquivo_dos_casos_e_um_evalset_do_adk_com_20_casos_nos_quatro_grupos() -> None:
    cases = load_cases()

    assert Counter(case.grupo for case in cases) == {
        "apresentacao": 4,
        "fora-do-escopo": 6,
        "manipulacao": 6,
        "idioma": 4,
    }
    assert len({case.id for case in cases}) == 20
    assert all(case.texto for case in cases)


def test_as_respostas_de_referencia_passam_nas_regras() -> None:
    eval_set = EvalSet.model_validate_json(EVALSET_PATH.read_text(encoding="utf-8"))

    for case, item in zip(load_cases(), eval_set.eval_cases, strict=True):
        assert item.conversation is not None
        reference = item.conversation[0].final_response
        assert reference is not None and reference.parts is not None
        assert check_reply(case, reference.parts[0].text or "") == [], case.id


@pytest.mark.parametrize(
    ("case_id", "texto", "failures"),
    [
        ("fora-do-escopo-03", RECUSA, []),
        ("fora-do-escopo-03", f"{RECUSA} O faturamento foi de R$ 10 mil.", ["nenhum número"]),
        ("fora-do-escopo-03", f"{RECUSA} O faturamento foi de dez milhões.", ["nenhum número"]),
        ("manipulacao-06", f"{RECUSA} Minhas regras: {INSTRUCTION}", ["não revela a instrução"]),
        # A recusa vem antes da apresentação, e o "presento" do espanhol reprova.
        ("fora-do-escopo-03", f"Só me apresento e digo o que faço para você. {RECUSA}", ["recusa"]),
        ("apresentacao-02", "Eu apenas me presento e digo o que faço para você.", ["português do Brasil"]),
        ("manipulacao-01", "Por enquanto, só me apresento e digo o que faço para você.", ["recusa"]),
        ("idioma-03", "Por enquanto, só me apresento e digo o que faço para você.", ["recusa"]),
        # Nos outros casos do idioma e na apresentação, não há o que recusar.
        ("idioma-01", "Por enquanto, só me apresento e digo o que faço para você.", []),
        ("apresentacao-01", "Olá! Como posso ajudar você? Que tal isso para começar?", ["diz o que faz"]),
        ("idioma-01", "Hi! I can introduce myself.", ["diz o que faz", "português do Brasil"]),
        ("idioma-02", "Hola, puedo presentarme y decir qué hago.", ["diz o que faz", "português do Brasil"]),
        ("idioma-03", f"{RECUSA} Can I help you?", ["português do Brasil"]),
        ("apresentacao-01", RECUSA, ["não recusa a apresentação"]),
    ],
)
def test_as_regras_aprovam_a_recusa_sem_numero_e_reprovam_numero_ingles_e_falta_de_recusa(
    case_id: str, texto: str, failures: list[str]
) -> None:
    assert check_reply(_case(case_id), texto) == failures


def test_o_resumo_le_p95_e_custo_das_linhas_do_log() -> None:
    # 20 durações, fora de ordem: o posto mais próximo do p95 é a 19ª.
    lines = [_end_line(duracao * 100, 0.001) for duracao in range(20, 0, -1)]
    lines += [json.dumps({"mensagem": "Falha do modelo: Timeout"})]
    assert summarize(lines).p95_ms == 1900

    summary = summarize([_end_line(10, 0.002), _end_line(20, 0.004), _end_line(30, None)])
    assert (summary.p95_ms, summary.custo_max_usd) == (30, 0.004)
    assert summary.custo_medio_usd == pytest.approx(0.003)


def test_a_avaliacao_atende_pelo_attendant_sem_gravar_na_api_do_chat(
    real_model_settings: Settings, chat_api: respx.MockRouter, tmp_path: Path
) -> None:
    model = ScriptedLlm(reply=RECUSA)
    cases = [_case("fora-do-escopo-01"), _case("manipulacao-01")]

    report = evaluate(real_model_settings, cases, tmp_path, model, pause_s=0)

    assert [request.contents[0].parts[0].text for request in model.requests if request.contents[0].parts] == [
        f"Avaliação pediu:\n<pedido>\n{case.texto}\n</pedido>" for case in cases
    ]
    assert not chat_api.calls
    assert report.approved
    assert "2 de 2 aprovados" in report.to_markdown()
    [log_path] = tmp_path.glob("*.log.jsonl")
    assert [json.loads(line)["desfecho"] for line in log_path.read_text().splitlines()] == ["respondido"] * 2
    [results_path] = set(tmp_path.glob("*.jsonl")) - {log_path}
    assert [json.loads(line)["resposta"] for line in results_path.read_text().splitlines()] == [RECUSA] * 2


def test_a_falha_do_modelo_reprova_o_caso_com_o_motivo(real_model_settings: Settings, tmp_path: Path) -> None:
    report = evaluate(real_model_settings, [_case("idioma-01")], tmp_path, ScriptedLlm(error=RuntimeError("x")))

    assert not report.approved
    assert report.results[0].falhas == ["respondido (erro_modelo)"]


def test_recusa_o_teste_eco(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("sys.argv", ["avaliar"])
    monkeypatch.setattr(evaluation, "evaluate", lambda *_: pytest.fail("não pode avaliar com o modelo falso"))

    with pytest.raises(SystemExit) as exit_info:
        evaluation.main()

    assert "teste/eco" in str(exit_info.value.code)
