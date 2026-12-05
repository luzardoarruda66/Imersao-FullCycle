import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Notification } from "@/lib/notifications";
import { ActivityPage } from "./activity-page";

const navigation = vi.hoisted(() => ({ search: "", refresh: vi.fn() }));
const realtime = vi.hoisted(() => ({ listeners: new Set<(event: unknown) => void>() }));
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (_type: string, listener: (event: unknown) => void) => {
      realtime.listeners.add(listener);
      return () => realtime.listeners.delete(listener);
    },
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/atividade",
  useSearchParams: () => new URLSearchParams(navigation.search),
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const notification = (id: string, extra: Partial<Notification> = {}): Notification => ({
  id,
  tipo: "mensagem",
  mencao: true,
  direta: false,
  conversa: { id: "c1", tipo: "canal_publico", nome: "geral" },
  mensagem_id: `m-${id}`,
  autor: { id: "p1", nome: "Rafael", usuario: "rafael" },
  trecho: `trecho ${id}`,
  criada_em: new Date(Date.now() - 5 * 60_000).toISOString(),
  lida: false,
  ...extra,
});

const fetchMock = vi.fn<(url: string) => Promise<Response>>();
/** As não lidas têm resposta própria: o resto do teste só cuida das listas. */
let unread = { todas: 0, mencoes: 0, diretas: 0 };
const listCalls = () => fetchMock.mock.calls.filter(([url]) => !url.includes("nao-lidas"));
const reply = (notificacoes: Notification[], tem_mais = false) => Response.json({ notificacoes, tem_mais });
const open = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ActivityPage />
    </SWRConfig>,
  );

describe("ActivityPage", () => {
  beforeEach(() => {
    navigation.search = "";
    navigation.refresh.mockReset();
    fetchMock.mockReset();
    unread = { todas: 0, mencoes: 0, diretas: 0 };
    realtime.listeners.clear();
    vi.stubGlobal("fetch", (url: string) => (url.includes("nao-lidas") ? Promise.resolve(Response.json(unread)) : fetchMock(url)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lista com título, trecho, há quanto tempo e destino; a não lida se distingue também no texto", async () => {
    fetchMock.mockResolvedValue(
      reply([notification("1"), notification("2", { direta: true, lida: true, conversa: { id: "c2", tipo: "direta", nome: "Rafael" } })]),
    );
    open();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando notificações");
    const [unread, read] = await screen.findAllByRole("listitem");
    expect(unread).toHaveTextContent("Não lida: Rafael mencionou você em #geral");
    expect(unread).toHaveTextContent("há 5 min");
    expect(unread).toHaveTextContent("trecho 1");
    expect(unread!.querySelector("a")).toHaveAttribute("href", "/conversas/c1?mensagem=m-1");
    expect(read).toHaveTextContent("Rafael enviou uma mensagem direta");
    expect(read).not.toHaveTextContent("Não lida");
    expect(fetchMock).toHaveBeenCalledWith("/api/notificacoes?aba=todas");
  });

  it("a aba vem da URL, e trocar de aba pelo teclado a reescreve", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    navigation.search = "aba=mencoes";
    fetchMock.mockImplementation(async () => reply([]));
    open();
    expect(screen.getByRole("tab", { name: "Menções" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Quando alguém mencionar você com @, a mensagem aparece aqui.")).toBeInTheDocument();
    screen.getByRole("tab", { name: "Menções" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(replace).toHaveBeenLastCalledWith(null, "", "/atividade?aba=diretas"));
    replace.mockRestore();
  });

  it("cada aba tem o próprio vazio, e Tarefas não pede nada à API", async () => {
    fetchMock.mockImplementation(async () => reply([]));
    navigation.search = "aba=diretas";
    const first = open();
    expect(await screen.findByText("Novas mensagens diretas aparecem aqui.")).toBeInTheDocument();
    first.unmount();
    fetchMock.mockClear();
    navigation.search = "aba=tarefas";
    open();
    expect(screen.getByText("Nenhuma tarefa delegada")).toBeInTheDocument();
    expect(listCalls()).toEqual([]);
  });

  it("na falha, diz o erro e tenta de novo", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 })).mockImplementation(async () => reply([notification("1")]));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("trecho 1")).toBeInTheDocument();
  });

  it("carrega a página seguinte pela última notificação", async () => {
    fetchMock.mockImplementation(async (url) => (url.includes("antes=2") ? reply([notification("3")]) : reply([notification("1"), notification("2")], true)));
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("trecho 3")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it("as abas mostram as não lidas de cada uma, e a notificação nova entra sem pedir de novo", async () => {
    unread = { todas: 120, mencoes: 1, diretas: 0 };
    fetchMock.mockImplementation(async () => reply([notification("1", { criada_em: "2026-01-01T10:00:00.000Z" })]));
    open();
    expect(await screen.findByRole("tab", { name: "Todas, 99+ notificações não lidas" })).toHaveTextContent("99+");
    expect(screen.getByRole("tab", { name: "Menções, 1 notificação não lida" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mensagens diretas" })).toHaveTextContent(/^Mensagens diretas$/);
    await screen.findByText("trecho 1");
    const calls = listCalls().length;
    act(() => {
      for (const listener of [...realtime.listeners]) listener({ dados: { notificacao: notification("2"), nao_lidas: unread } });
    });
    await waitFor(() => expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("trecho 2"));
    expect(listCalls()).toHaveLength(calls);
  });

  it("com a sessão encerrada, relê a casca", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    open();
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
  });
});
