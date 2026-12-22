import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { SWRConfig, useSWRConfig, type ScopedMutator } from "swr";
import { sendMessageAction } from "@/app/actions/conversations";
import { AGENTS_KEY, type AgentList } from "@/lib/agents";
import { MessageComposer } from "./message-composer";

vi.mock("@/app/actions/conversations", () => ({ sendMessageAction: vi.fn() }));
const action = vi.mocked(sendMessageAction);
const fetchMock = vi.fn();

const BIA = { id: "p2", nome: "Bia Souza", usuario: "bia", tipo: "pessoa", cargo: "Designer" };
const CAIO = { id: "p3", nome: "Caio Lima", usuario: "caio", tipo: "pessoa", cargo: null };
const ASSISTENTE = { id: "b1", nome: "Assistente", usuario: "assistente", tipo: "agente", cargo: null };
const agent = (id: string, nome: string, conectado: boolean) => ({ id, nome, usuario: nome.toLowerCase(), descricao: "Ajuda.", conectado });
const PLACEHOLDER = "Mensagem para #geral";

const reply = (pessoas: object[]) => ({ ok: true, status: 200, json: async () => ({ pessoas }) });
const urlOf = (call: unknown[]) => String(call[0]);

let mutateCache: ScopedMutator;
function CacheHandle() {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    mutateCache = mutate;
  }, [mutate]);
  return null;
}

function setup(agents?: AgentList) {
  const user = userEvent.setup();
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <CacheHandle />
      <MessageComposer conversationId="c 1" placeholder={PLACEHOLDER} onSent={() => {}} />
    </SWRConfig>,
  );
  // A lista de agentes chega ao cache pela lateral (`useAgentList`); aqui ela é posta direto.
  if (agents) act(() => void mutateCache(AGENTS_KEY, agents, { revalidate: false }));
  return { user, field: screen.getByRole("textbox", { name: PLACEHOLDER }) };
}
const options = () => screen.queryAllByRole("option").map((option) => option.textContent);

describe("MessageComposer: lista de @", () => {
  beforeEach(() => {
    action.mockReset();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(reply([BIA, CAIO]));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("abre a lista dos participantes ao digitar @, pela rota do BFF da conversa", async () => {
    const { user, field } = setup();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(field, "Bom dia, @");
    const listbox = await screen.findByRole("listbox", { name: "Pessoas para mencionar" });
    await waitFor(() => expect(within(listbox).getAllByRole("option")).toHaveLength(2));
    expect(urlOf(fetchMock.mock.calls.at(-1)!)).toBe("/api/conversas/c%201/mencionaveis?busca=");
    expect(options()[0]).toContain("Bia Souza");
    expect(options()[0]).toContain("@bia");
  });

  it("o agente aparece com o avatar e a marca Agente e pode ser escolhido", async () => {
    fetchMock.mockResolvedValue(reply([ASSISTENTE, BIA, CAIO]));
    const { user, field } = setup();
    await user.type(field, "oi @");
    const option = await screen.findByRole("option", { name: /Assistente/ });
    expect(option).toHaveTextContent("@assistente · Agente");
    expect(option.querySelector("svg.lucide-bot")).not.toBeNull();
    // A pessoa, com o avatar de iniciais e o cargo; sem cargo, só o @usuário.
    expect(screen.getByRole("option", { name: /Bia Souza/ })).toHaveTextContent("@bia · Designer");
    expect(screen.getByRole("option", { name: /Bia Souza/ }).querySelector("svg.lucide-bot")).toBeNull();
    expect(screen.getByRole("option", { name: /Caio Lima/ })).toHaveTextContent(/@caio$/);

    await user.keyboard("{Enter}");
    expect(field).toHaveValue("oi @assistente ");
    await user.type(field, "e @");
    await user.click(await screen.findByRole("option", { name: /Assistente/ }));
    expect(field).toHaveValue("oi @assistente e @assistente ");
  });

  it("agente_atualizado muda a lista de @ sem nova requisição", async () => {
    fetchMock.mockResolvedValue(reply([ASSISTENTE, BIA]));
    const { user, field } = setup({ agentes: [agent("b1", "Assistente", true), agent("b2", "Vendas", false)], administradores: [] });
    await user.type(field, "@");
    await screen.findByRole("option", { name: /Assistente/ });
    const calls = fetchMock.mock.calls.length;

    act(() => void mutateCache(AGENTS_KEY, { agentes: [agent("b1", "Assistente", false), agent("b2", "Vendas", true)], administradores: [] }, { revalidate: false }));
    expect(options()).toEqual([expect.stringContaining("Bia Souza"), expect.stringContaining("Vendas")]);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it("filtra pelo que vem depois do @", async () => {
    const { user, field } = setup();
    await user.type(field, "@Bi");
    await waitFor(() => expect(fetchMock.mock.calls.map(urlOf)).toContain("/api/conversas/c%201/mencionaveis?busca=bi"));
  });

  it("escolhe com as setas e Enter: insere o @usuário, fecha a lista e não envia a mensagem", async () => {
    const { user, field } = setup();
    await user.type(field, "oi @");
    await screen.findByRole("option", { name: /Bia Souza/ });
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: /Caio Lima/ })).toHaveAttribute("aria-selected", "true");
    expect(field).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: /Caio Lima/ }).id);
    await user.keyboard("{Enter}");
    expect(field).toHaveValue("oi @caio ");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("enquanto a busca do que foi digitado não volta, Enter não escolhe quem sobrou da busca anterior", async () => {
    // Só a busca vazia responde; as dos termos seguintes ficam no ar.
    fetchMock.mockImplementation((url: string) => (url.endsWith("busca=") ? Promise.resolve(reply([BIA, CAIO])) : new Promise(() => {})));
    const { user, field } = setup();
    await user.type(field, "@");
    await screen.findByRole("option", { name: /Bia Souza/ });
    await user.type(field, "ca");
    expect(options()).toHaveLength(1);
    await user.keyboard("{Enter}");
    expect(field).toHaveValue("@caio ");
  });

  it("a seta para cima volta e dá a volta pela lista", async () => {
    const { user, field } = setup();
    await user.type(field, "@");
    await screen.findByRole("option", { name: /Bia Souza/ });
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("option", { name: /Caio Lima/ })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: /Bia Souza/ })).toHaveAttribute("aria-selected", "true");
  });

  it("Tab também escolhe, e o clique escolhe a pessoa clicada", async () => {
    const { user, field } = setup();
    await user.type(field, "@");
    await screen.findByRole("option", { name: /Bia Souza/ });
    await user.keyboard("{Tab}");
    expect(field).toHaveValue("@bia ");

    await user.type(field, "e @");
    await user.click(await screen.findByRole("option", { name: /Caio Lima/ }));
    expect(field).toHaveValue("@bia e @caio ");
  });

  it("Esc fecha a lista sem mexer no texto, e ela volta ao digitar de novo", async () => {
    const { user, field } = setup();
    await user.type(field, "@b");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field).toHaveValue("@b");
    await user.type(field, "i");
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
  });

  it("fecha ao apagar o @ e não abre em e-mail", async () => {
    const { user, field } = setup();
    await user.type(field, "@");
    await screen.findByRole("listbox");
    await user.keyboard("{Backspace}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(field, "ana@empresa");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("sem resultado, avisa que ninguém foi encontrado e Enter envia a mensagem como texto", async () => {
    fetchMock.mockResolvedValue(reply([]));
    action.mockResolvedValue({ status: "error", message: "x" });
    const { user, field } = setup();
    await user.type(field, "@zz");
    expect(await screen.findByText("Nenhuma pessoa encontrada")).toBeInTheDocument();
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(action.mock.calls[0]![2])).toEqual({ texto: "@zz", envio_id: expect.any(String), fuso: expect.any(String) });
  });

  it("avisa quando a busca falha, sem derrubar o campo", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });
    const { user, field } = setup();
    await user.type(field, "@");
    expect(await screen.findByText("Não foi possível buscar as pessoas.")).toBeInTheDocument();
    await user.type(field, "x");
    expect(field).toHaveValue("@x");
  });

  it("Enter com a lista fechada continua enviando", async () => {
    action.mockResolvedValue({ status: "error", message: "x" });
    const { user, field } = setup();
    await user.type(field, "oi{Enter}");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  });
});
