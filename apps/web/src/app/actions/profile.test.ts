import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { callChatApi, clearSessionCookie } from "@/server/chat-api";
import { updateProfileAction } from "./profile";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/chat-api", () => ({ callChatApi: vi.fn(), clearSessionCookie: vi.fn() }));
const api = vi.mocked(callChatApi);

const save = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ nome: "Ana", cargo: "", telefone: "", emoji: "", status: "", ...fields })) data.set(key, value);
  return updateProfileAction({ status: "idle" }, data);
};

describe("updateProfileAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.mockResolvedValue({ kind: "ok", status: 200, data: {} as never });
  });

  it("manda os cinco campos aparados e relê a casca", async () => {
    const result = await save({ nome: "  Ana Souza ", cargo: " Engenheira ", emoji: "🎧" });
    expect(result).toEqual({ status: "success" });
    expect(api).toHaveBeenCalledWith("/v1/eu/perfil", {
      method: "PUT",
      body: { nome: "Ana Souza", cargo: "Engenheira", telefone: "", emoji: "🎧", status: "" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it.each([
    ["nome", "   ", "Informe seu nome completo."],
    ["nome", "a".repeat(81), "O nome pode ter no máximo 80 caracteres."],
    ["cargo", "a".repeat(81), "O cargo pode ter no máximo 80 caracteres."],
    ["telefone", "1".repeat(31), "O telefone pode ter no máximo 30 caracteres."],
    ["status", "a".repeat(101), "A mensagem de status pode ter no máximo 100 caracteres."],
  ])("recusa %s inválido junto do campo, sem chamar a API", async (field, value, message) => {
    const result = await save({ [field]: value });
    expect(result).toEqual({ status: "error", fieldErrors: { [field]: message } });
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    ["dados_invalidos", "Dados inválidos."],
    ["erro_interno", "Não foi possível salvar o perfil. Confira sua conexão e tente de novo."],
  ])("traduz o erro %s da API no erro geral", async (code, message) => {
    api.mockResolvedValue({ kind: "error", status: 400, code, message: "x" });
    expect(await save({})).toEqual({ status: "error", general: message });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("com a sessão inválida, apaga o cookie e manda para Entrar", async () => {
    api.mockResolvedValue({ kind: "invalid-session" });
    await save({});
    expect(clearSessionCookie).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/entrar");
  });
});
