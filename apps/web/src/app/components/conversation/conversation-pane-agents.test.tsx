import type { ChatEvent, ChatMessage } from "chat-events";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sendMessageAction } from "@/app/actions/conversations";
import { SidebarAgents } from "@/app/components/agent/sidebar-agents";
import type { RespondingAgent } from "@/lib/agent-activity";
import { fetchMessagePage } from "@/lib/reading";
import { ConversationPane } from "./conversation-pane";

type Handler = (event: ChatEvent) => void;
const realtime = vi.hoisted(() => ({
  listeners: new Map<string, Set<(event: ChatEvent) => void>>(),
  stateListeners: new Set<() => void>(),
  state: "connected",
}));

vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (type: string, callback: Handler) => {
      const set = realtime.listeners.get(type) ?? new Set();
      realtime.listeners.set(type, set.add(callback));
      return () => set.delete(callback);
    },
    subscribeState: (callback: () => void) => {
      realtime.stateListeners.add(callback);
      return () => realtime.stateListeners.delete(callback);
    },
    getState: () => realtime.state,
    sendTyping: vi.fn(),
  }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/agents", () => ({ setAgentConnectionAction: vi.fn() }));
vi.mock("@/app/actions/conversations", () => ({
  sendMessageAction: vi.fn(),
  openDirectAction: vi.fn(),
  editMessageAction: vi.fn(),
  deleteMessageAction: vi.fn(),
  markReadAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/reading", async (original) => ({ ...(await original<typeof import("@/lib/reading")>()), fetchMessagePage: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const assistente = { id: "b1", nome: "Assistente", usuario: "assistente" };
const ana = { id: "p1", nome: "Ana", usuario: "ana" };
const TYPING = "Assistente está digitando…";
const REPLIED = "Nova mensagem de Assistente.";

const message = (id: string, autor: ChatMessage["autor"], minute: number, conversa = "c1"): ChatMessage => ({
  id,
  conversa_id: conversa,
  autor,
  texto: `texto ${id}`,
  criada_em: `2026-11-24T10:${String(minute).padStart(2, "0")}:00.000Z`,
  mencoes: [],
  citacao: null,
  editada_em: null,
  apagada: false,
});
const botMessage = (id: string, minute: number, conversa = "c1") => message(id, { ...assistente, bot: true }, minute, conversa);

const emit = (event: ChatEvent) =>
  act(() => {
    for (const listener of [...(realtime.listeners.get(event.tipo) ?? [])]) listener(event);
  });
/** A conexão cai e volta: o que aconteceu no meio não chega pelo evento só ao vivo. */
const reconnect = () =>
  act(() => {
    for (const state of ["reconnecting", "connected"]) {
      realtime.state = state;
      for (const listener of [...realtime.stateListeners]) listener();
    }
  });
const receive = (m: ChatMessage) =>
  emit({
    id: `e-${m.id}`,
    tipo: "mensagem_criada",
    momento: m.criada_em,
    dados: { conversa_id: m.conversa_id, mensagem: m, contagens: { nao_lidas: 1, mencoes: 0 } },
  } as ChatEvent);
const responding = (respondendo: boolean, pedido_id = "r1", conversa_id = "c1") =>
  emit({
    id: `ao_vivo-${pedido_id}`,
    tipo: "agente_respondendo",
    momento: "agora",
    dados: { conversa_id, pedido_id, agente: assistente, respondendo },
  });
const personTyping = () =>
  emit({ id: "ao_vivo-d", tipo: "digitando", momento: "agora", dados: { conversa_id: "c1", pessoa: { id: "p2", usuario: "bia" } } });

// Os itens da leitura são constantes: a mesma referência é a mesma leitura; uma lista nova é uma releitura da página.
const first = [message("m1", ana, 0)];
// A lateral fica montada na casca inteira, também antes de a conversa abrir.
const shell = (content: React.ReactNode = null) => (
  <>
    <SidebarAgents initial={null} memberId="p1" sessionAdmin={false} />
    {content}
  </>
);
const pane = (initialResponding?: RespondingAgent[], hasMore = false) =>
  shell(
    <ConversationPane
      conversationId="c1"
      placeholder="Mensagem para #geral"
      initialMessages={first}
      initialHasMore={hasMore}
      initialResponding={initialResponding}
      intro={null}
      currentMemberId="p1"
    />,
  );
const reading = (...ids: string[]): RespondingAgent[] => ids.map((pedido_id) => ({ pedido_id, agente: assistente }));
/** A região do indicador nasce vazia e se enche logo depois da montagem. */
const settle = () => act(() => void vi.advanceTimersByTime(0));
const open = (ui: React.ReactElement) => {
  const view = render(ui);
  settle();
  return view;
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  realtime.state = "connected";
  vi.mocked(sendMessageAction).mockReset();
  vi.mocked(fetchMessagePage).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("ConversationPane: indicador do agente", () => {
  it("mostra o indicador da leitura da conversa", () => {
    open(pane(reading("r1")));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });

  it("o evento verdadeiro mostra e o falso esconde", () => {
    open(pane());
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    responding(true);
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    responding(false, "r9");
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    responding(false);
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("a mensagem do bot esconde", () => {
    open(pane());
    responding(true);
    receive(message("m2", ana, 1));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    receive(botMessage("m3", 2));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("some aos 2 minutos", () => {
    open(pane(reading("r1")));
    act(() => void vi.advanceTimersByTime(119_000));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("o agente toma o lugar do digitando das pessoas", () => {
    open(pane());
    personTyping();
    responding(true);
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    expect(screen.queryByText("@bia está digitando")).not.toBeInTheDocument();
    responding(false);
    expect(screen.getByText("@bia está digitando")).toBeInTheDocument();
  });

  it("evento de outra conversa não muda nada", () => {
    open(pane());
    responding(true, "r1", "c2");
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    responding(true);
    responding(false, "r1", "c2");
    receive(botMessage("m9", 3, "c2"));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    expect(screen.queryByText(REPLIED)).not.toBeInTheDocument();
  });

  it("a releitura da conversa troca os pedidos: o evento perdido na queda é corrigido", () => {
    const { rerender } = open(pane([]));
    responding(true);
    reconnect();
    rerender(pane([]));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    rerender(pane(reading("r2")));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });

  it("o falso e a mensagem do bot chegados durante a releitura não deixam o indicador voltar", () => {
    const { rerender } = open(pane(reading("r1", "r2")));
    responding(false, "r1");
    receive(botMessage("m2", 1));
    rerender(pane(reading("r1", "r2")));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("o verdadeiro chegado durante a releitura não é apagado pela leitura mais velha", () => {
    const { rerender } = open(pane([]));
    reconnect();
    responding(true);
    rerender(pane([]));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });

  it("os eventos chegados entre a leitura e a abertura da conversa valem", () => {
    const { rerender } = open(shell());
    responding(false, "r1");
    rerender(pane(reading("r1")));
    settle();
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();

    rerender(shell());
    responding(true, "r2");
    rerender(pane([]));
    settle();
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });

  it("voltar à conversa com a mesma leitura guardada não traz de volta o pedido antigo", () => {
    const old = reading("r1");
    const { rerender } = open(pane(old));
    responding(false);
    rerender(shell());
    act(() => void vi.advanceTimersByTime(300_000));
    responding(false, "r9");
    rerender(pane(old));
    settle();
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });
});

describe("ConversationPane: anúncios do agente", () => {
  it("o indicador fica na região educada", () => {
    open(pane());
    const regions = screen.getAllByRole("status");
    responding(true);
    const region = screen.getByText(TYPING).closest("[role=status]");
    expect(region).toHaveAttribute("aria-live", "polite");
    // A região já estava na tela antes do texto: é isso que faz o leitor de tela anunciar.
    expect(regions).toContain(region);
  });

  it("anuncia a chegada da resposta do agente", () => {
    open(pane());
    const regions = screen.getAllByRole("status");
    responding(true);
    receive(botMessage("m2", 1));
    const region = screen.getByText(REPLIED).closest("[role=status]");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(regions).toContain(region);
    responding(false);
    expect(region).toHaveTextContent(REPLIED);

    responding(true, "r2");
    expect(region).toBeEmptyDOMElement();
    receive(botMessage("m3", 2));
    expect(region).toHaveTextContent(REPLIED);
  });

  it("mensagem de pessoa não anuncia", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(sendMessageAction).mockResolvedValue({
      status: "sent",
      message: message("m3", ana, 2),
      agentesDesconectados: [],
      pedidosRecusados: [],
    });
    vi.mocked(fetchMessagePage).mockResolvedValue({ mensagens: [{ ...botMessage("m0", 0), criada_em: "2026-11-24T09:00:00.000Z" }], tem_mais: false });
    open(pane([], true));
    receive(message("m2", { id: "p2", nome: "Bia", usuario: "bia" }, 1));
    await user.type(screen.getByRole("textbox", { name: "Mensagem para #geral" }), "oi{Enter}");
    expect(await screen.findByText("texto m3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Carregar mensagens anteriores" }));
    expect(await screen.findByText("texto m0")).toBeInTheDocument();
    expect(screen.queryByText(/^Nova mensagem de/)).not.toBeInTheDocument();
  });

  it("anuncia cada resposta, também duas seguidas do mesmo agente", () => {
    open(pane());
    receive(botMessage("m2", 1));
    const before = screen.getByText(REPLIED);
    const region = before.closest("[role=status]");
    receive(botMessage("m3", 2));
    const after = screen.getByText(REPLIED);
    // Um nó novo na mesma região: o texto igual no mesmo nó não muda o DOM, e o leitor de tela não o lê.
    expect(after).not.toBe(before);
    expect(after.closest("[role=status]")).toBe(region);
  });

  it("a região do indicador nasce vazia, também com o agente já respondendo", () => {
    const { rerender } = render(shell());
    responding(true);
    rerender(pane(reading("r1")));
    const regions = screen.getAllByRole("status");
    for (const region of regions) expect(region).toBeEmptyDOMElement();
    settle();
    expect(regions).toContain(screen.getByText(TYPING).closest("[role=status]"));
  });
});
