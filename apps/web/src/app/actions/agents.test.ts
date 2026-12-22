import { redirect } from "next/navigation";
import { clearSessionCookie } from "@/server/chat-api";
import { setAgentConnection } from "@/server/agents";
import { setAgentConnectionAction } from "./agents";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/chat-api", () => ({ clearSessionCookie: vi.fn() }));
vi.mock("@/server/agents", () => ({ setAgentConnection: vi.fn() }));
const api = vi.mocked(setAgentConnection);

const AGENT = { id: "b1", nome: "Assistente", usuario: "assistente", descricao: "Ajuda.", conectado: true };

describe("conecta, desconecta e traduz os erros", () => {
  beforeEach(() => vi.clearAllMocks());

  it("conecta e devolve o agente", async () => {
    api.mockResolvedValue({ kind: "ok", status: 200, data: AGENT });
    expect(await setAgentConnectionAction("b1", true)).toEqual({ status: "ok", agente: AGENT });
    expect(api).toHaveBeenCalledWith("b1", true);
  });

  it("desconecta pela mesma ação", async () => {
    api.mockResolvedValue({ kind: "ok", status: 200, data: { ...AGENT, conectado: false } });
    expect(await setAgentConnectionAction("b1", false)).toEqual({ status: "ok", agente: { ...AGENT, conectado: false } });
    expect(api).toHaveBeenCalledWith("b1", false);
  });

  it.each([
    ["", true],
    ["b1", "sim"],
  ])("recusa a entrada inválida (%j, %j) sem chamar a API", async (id, conectado) => {
    const result = await setAgentConnectionAction(id as string, conectado as boolean);
    expect(result).toEqual({ status: "error", code: "dados_invalidos", message: "Não foi possível conectar o agente" });
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    [true, "somente_administrador", "Só administradores conectam agentes"],
    [false, "somente_administrador", "Só administradores desconectam agentes"],
    [true, "agente_inexistente", "Este agente não está mais no catálogo"],
    [true, "dados_invalidos", "Não foi possível conectar o agente"],
    [false, "dados_invalidos", "Não foi possível desconectar o agente"],
  ])("conectado=%s com %s responde a mensagem do frame", async (conectado, code, message) => {
    api.mockResolvedValue({ kind: "error", status: 403, code, message: "x" });
    expect(await setAgentConnectionAction("b1", conectado)).toEqual({ status: "error", code, message });
  });

  it("um código que a tela não trata vira a falha genérica", async () => {
    api.mockResolvedValue({ kind: "error", status: 409, code: "outro", message: "x" });
    expect(await setAgentConnectionAction("b1", true)).toEqual({
      status: "error",
      code: "falhou",
      message: "Não foi possível conectar o agente",
    });
  });

  it("com a API fora do ar, responde a falha de conectar", async () => {
    api.mockResolvedValue({ kind: "unavailable" });
    expect(await setAgentConnectionAction("b1", true)).toEqual({
      status: "error",
      code: "indisponivel",
      message: "Não foi possível conectar o agente",
    });
  });

  it("com a sessão inválida, apaga o cookie e manda para Entrar", async () => {
    api.mockResolvedValue({ kind: "invalid-session" });
    await setAgentConnectionAction("b1", true);
    expect(clearSessionCookie).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/entrar");
  });
});
