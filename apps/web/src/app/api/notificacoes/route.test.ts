import { clearSessionCookie } from "@/server/chat-api";
import { getNotifications } from "@/server/notifications";
import { GET } from "./route";

vi.mock("@/server/notifications", () => ({ getNotifications: vi.fn() }));
vi.mock("@/server/chat-api", () => ({ clearSessionCookie: vi.fn() }));
const read = vi.mocked(getNotifications);
const clear = vi.mocked(clearSessionCookie);

const call = (query = "") => GET(new Request(`http://localhost/api/notificacoes${query}`));

describe("GET /api/notificacoes", () => {
  beforeEach(() => {
    read.mockReset();
    clear.mockReset();
  });

  it("repassa a aba e a âncora; sem aba, pede Todas", async () => {
    read.mockResolvedValue({ kind: "ok", status: 200, data: { notificacoes: [], tem_mais: false } });
    expect(await (await call()).json()).toEqual({ notificacoes: [], tem_mais: false });
    await call("?aba=mencoes&antes=n1");
    expect(read.mock.calls).toEqual([
      ["todas", undefined],
      ["mencoes", "n1"],
    ]);
  });

  it("recusa aba desconhecida e parâmetro repetido sem chamar a API", async () => {
    for (const query of ["?aba=tarefas", "?aba=todas&aba=mencoes", "?antes=a&antes=b"]) expect((await call(query)).status, query).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });

  it("com a sessão inválida, apaga o cookie e responde 401; com a API fora, 503", async () => {
    read.mockResolvedValueOnce({ kind: "invalid-session" }).mockResolvedValueOnce({ kind: "unavailable" });
    expect((await call()).status).toBe(401);
    expect(clear).toHaveBeenCalledTimes(1);
    expect((await call()).status).toBe(503);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
