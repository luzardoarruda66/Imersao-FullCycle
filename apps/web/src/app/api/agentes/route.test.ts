import { clearSessionCookie } from "@/server/chat-api";
import { getAgents } from "@/server/agents";
import { GET } from "./route";

vi.mock("@/server/agents", () => ({ getAgents: vi.fn() }));
vi.mock("@/server/chat-api", () => ({ clearSessionCookie: vi.fn() }));
const agents = vi.mocked(getAgents);
const clear = vi.mocked(clearSessionCookie);

describe("GET /api/agentes", () => {
  beforeEach(() => {
    agents.mockReset();
    clear.mockReset();
  });

  it("repassa a lista só com os campos da tela", async () => {
    agents.mockResolvedValue({
      kind: "ok",
      status: 200,
      data: {
        agentes: [{ id: "b1", nome: "Assistente", usuario: "assistente", descricao: "Ajuda.", conectado: true, catalogo_id: "assistente" } as never],
        administradores: [{ id: "p1", nome: "Luiz", usuario: "luiz", cargo: null, presenca: "ausente", email: "luiz@empresa.com" } as never],
      },
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      agentes: [{ id: "b1", nome: "Assistente", usuario: "assistente", descricao: "Ajuda.", conectado: true }],
      administradores: [{ id: "p1", nome: "Luiz", usuario: "luiz", cargo: null, presenca: "ausente" }],
    });
  });

  it("com a sessão inválida, apaga o cookie e responde 401", async () => {
    agents.mockResolvedValue({ kind: "invalid-session" });
    const res = await GET();
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("sessao_invalida");
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("com a API fora do ar, responde 503 e mantém o cookie", async () => {
    agents.mockResolvedValue({ kind: "unavailable" });
    const res = await GET();
    expect(res.status).toBe(503);
    expect(clear).not.toHaveBeenCalled();
  });

  it("um erro de negócio da API vira falha, sem o corpo da API", async () => {
    agents.mockResolvedValue({ kind: "error", status: 400, code: "x", message: "ruim" });
    const res = await GET();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { code: "erro_na_leitura" } });
  });
});
