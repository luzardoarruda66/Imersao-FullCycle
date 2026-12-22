import { callChatApi } from "./chat-api";
import { getSessionState } from "./session";
import { DISPATCH_TIMEOUT_MS, dispatchRequests, type OpenedRequest } from "./agent-requests";

vi.mock("./config", () => ({ config: { AGENTS_URL: "http://agents:3002", SERVICE_TOKEN: "token-de-servico" } }));
vi.mock("./chat-api", () => ({ callChatApi: vi.fn() }));
vi.mock("./session", () => ({ getSessionState: vi.fn() }));
const api = vi.mocked(callChatApi);
const session = vi.mocked(getSessionState);
const fetchMock = vi.fn<typeof fetch>();

const MEMBER = {
  id: "0192f4a0-0000-7000-8000-0000000000aa",
  email: "ana@empresa.com",
  nome: "Ana Souza",
  administrador: false,
  permissao_dados: true,
  perfil: {} as never,
  ausente_manual: false,
};
const ASSISTENTE = { id: "b-assistente", nome: "Assistente", usuario: "assistente", catalogo_id: "assistente" };
const RELATORIO = { id: "b-relatorio", nome: "Relatório", usuario: "relatorio", catalogo_id: "relatorio" };
const pedido = (id: string, agente = ASSISTENTE): OpenedRequest => ({ id, agente });
const status = (code: number) => new Response(code === 202 ? null : JSON.stringify({ error: { code: "x" } }), { status: code });
const options = { texto: "@assistente resuma hoje", fuso: "America/Recife" };

describe("dispatchRequests", () => {
  beforeEach(() => {
    api.mockReset();
    api.mockResolvedValue({ kind: "ok", status: 204, data: undefined });
    session.mockReset();
    session.mockResolvedValue({ kind: "member", member: MEMBER });
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(status(202));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("dispara um pedido por item com o Bearer, o corpo e 3 s", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await dispatchRequests([pedido("r1"), pedido("r2", RELATORIO)], options);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(timeout).toHaveBeenCalledWith(DISPATCH_TIMEOUT_MS);
    expect(DISPATCH_TIMEOUT_MS).toBe(3000);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://agents:3002/v1/pedidos");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({ Authorization: "Bearer token-de-servico", "Content-Type": "application/json" });
    expect(JSON.parse(String(init?.body))).toEqual({
      id: "r1",
      agente: "assistente",
      texto: options.texto,
      solicitante: { id: MEMBER.id, nome: "Ana Souza", administrador: false, permissao_dados: true },
      fuso: "America/Recife",
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toMatchObject({ id: "r2", agente: "relatorio" });
    timeout.mockRestore();
  });

  it("os disparos saem em paralelo", async () => {
    const releases: (() => void)[] = [];
    fetchMock.mockImplementation(() => new Promise((resolve) => releases.push(() => resolve(status(202)))));
    const done = dispatchRequests([pedido("r1"), pedido("r2", RELATORIO)], options);
    // Os dois saem antes de qualquer resposta chegar.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    releases.forEach((release) => release());
    expect(await done).toEqual([]);
  });

  it("202 é aceito", async () => {
    expect(await dispatchRequests([pedido("r1")], options)).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });

  it("429 recusa como limite", async () => {
    fetchMock.mockResolvedValue(status(429));
    const refused = await dispatchRequests([pedido("r1")], options);
    expect(api).toHaveBeenCalledWith("/v1/pedidos/r1/recusa", { method: "POST", body: { motivo: "limite" } });
    expect(refused).toEqual([{ id: "r1", agente: { id: "b-assistente", nome: "Assistente", usuario: "assistente" }, motivo: "limite" }]);
  });

  it.each([
    ["503", () => fetchMock.mockResolvedValue(status(503))],
    ["500", () => fetchMock.mockResolvedValue(status(500))],
    ["401", () => fetchMock.mockResolvedValue(status(401))],
    ["falha de rede", () => fetchMock.mockRejectedValue(new TypeError("fetch failed"))],
    ["tempo esgotado", () => fetchMock.mockRejectedValue(new DOMException("tempo", "TimeoutError"))],
  ])("erro, 503 e tempo esgotado recusam como nao_recebido (%s)", async (_name, arrange) => {
    arrange();
    const refused = await dispatchRequests([pedido("r1")], options);
    expect(api).toHaveBeenCalledWith("/v1/pedidos/r1/recusa", { method: "POST", body: { motivo: "nao_recebido" } });
    expect(refused).toEqual([{ id: "r1", agente: { id: "b-assistente", nome: "Assistente", usuario: "assistente" }, motivo: "nao_recebido" }]);
  });

  it("recusa com pedido_encerrado não vira aviso", async () => {
    fetchMock.mockResolvedValue(status(503));
    api.mockResolvedValue({ kind: "error", status: 409, code: "pedido_encerrado", message: "" });
    expect(await dispatchRequests([pedido("r1")], options)).toEqual([]);
  });

  it("recusa que falha por outro motivo ainda vira aviso", async () => {
    fetchMock.mockResolvedValue(status(429));
    api.mockResolvedValue({ kind: "unavailable" });
    expect(await dispatchRequests([pedido("r1")], options)).toHaveLength(1);
  });

  it("sem membro na sessão recusa sem disparar", async () => {
    session.mockResolvedValue({ kind: "unavailable" });
    const refused = await dispatchRequests([pedido("r1"), pedido("r2", RELATORIO)], options);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refused.map((item) => [item.id, item.motivo])).toEqual([
      ["r1", "nao_recebido"],
      ["r2", "nao_recebido"],
    ]);
  });
});
