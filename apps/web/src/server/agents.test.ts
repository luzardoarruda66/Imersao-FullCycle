import { callChatApi } from "./chat-api";
import { getAgents, setAgentConnection } from "./agents";

vi.mock("./chat-api", () => ({ callChatApi: vi.fn() }));
const api = vi.mocked(callChatApi);

const AGENT = { id: "b1", nome: "Assistente", usuario: "assistente", descricao: "Ajuda.", conectado: true };
const ADMIN = { id: "p1", nome: "Luiz", usuario: "luiz", cargo: null, presenca: "ausente" };

describe("a camada de agentes devolve só os campos da tela", () => {
  beforeEach(() => api.mockReset());

  it("na lista, corta os campos que a tela não usa", async () => {
    api.mockResolvedValue({
      kind: "ok",
      status: 200,
      data: { agentes: [{ ...AGENT, catalogo_id: "assistente" }], administradores: [{ ...ADMIN, email: "luiz@empresa.com" }] },
    });
    expect(await getAgents()).toEqual({ kind: "ok", status: 200, data: { agentes: [AGENT], administradores: [ADMIN] } });
  });

  it("na conexão, devolve o agente só com os campos da tela", async () => {
    api.mockResolvedValue({ kind: "ok", status: 200, data: { ...AGENT, catalogo_id: "assistente" } });
    expect(await setAgentConnection("b1", true)).toEqual({ kind: "ok", status: 200, data: AGENT });
    expect(api).toHaveBeenCalledWith("/v1/agentes/b1/conexao", { method: "PUT", body: { conectado: true } });
  });

  it("repassa a falha como veio", async () => {
    api.mockResolvedValue({ kind: "unavailable" });
    expect(await setAgentConnection("b1", false)).toEqual({ kind: "unavailable" });
  });
});
