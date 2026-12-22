import type { ChatEvent, ChatMessage } from "chat-events";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sendMessageAction } from "@/app/actions/conversations";
import type { RespondingAgent } from "@/lib/agent-activity";
import { fetchMessagePage } from "@/lib/reading";
import { ConversationPane } from "./conversation-pane";

type Handler = (event: ChatEvent) => void;
const handlers: Record<string, Handler> = {};

vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (type: string, callback: Handler) => {
      handlers[type] = callback;
      return () => {};
    },
    sendTyping: vi.fn(),
  }),
}));
vi.mock("@/app/actions/conversations", () => ({
  sendMessageAction: vi.fn(),
  editMessageAction: vi.fn(),
  deleteMessageAction: vi.fn(),
  markReadAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/reading", async (original) => ({ ...(await original<typeof import("@/lib/reading")>()), fetchMessagePage: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const assistente = { id: "b1", nome: "Assistente", usuario: "assistente" };
const ana = { id: "p1", nome: "Ana", usuario: "ana" };
const TYPING = "Assistente está digitando…";
const REPLIED = "Assistente respondeu.";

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

const receive = (m: ChatMessage) =>
  act(() =>
    handlers.mensagem_criada!({
      id: `e-${m.id}`,
      tipo: "mensagem_criada",
      momento: m.criada_em,
      dados: { conversa_id: m.conversa_id, mensagem: m, contagens: { nao_lidas: 1, mencoes: 0 } },
    } as ChatEvent),
  );
const responding = (respondendo: boolean, pedido_id = "r1", conversa_id = "c1") =>
  act(() =>
    handlers.agente_respondendo!({
      id: `ao_vivo-${pedido_id}`,
      tipo: "agente_respondendo",
      momento: "agora",
      dados: { conversa_id, pedido_id, agente: assistente, respondendo },
    }),
  );
const personTyping = () =>
  act(() =>
    handlers.digitando!({ id: "ao_vivo-d", tipo: "digitando", momento: "agora", dados: { conversa_id: "c1", pessoa: { id: "p2", usuario: "bia" } } }),
  );

// Os itens da leitura são constantes: a mesma referência é a mesma leitura; uma lista nova é uma releitura da página.
const first = [message("m1", ana, 0)];
const pane = (initialResponding?: RespondingAgent[], hasMore = false) => (
  <ConversationPane
    conversationId="c1"
    placeholder="Mensagem para #geral"
    initialMessages={first}
    initialHasMore={hasMore}
    initialResponding={initialResponding}
    intro={null}
    currentMemberId="p1"
  />
);

beforeEach(() => {
  for (const key of Object.keys(handlers)) delete handlers[key];
  vi.mocked(sendMessageAction).mockReset();
  vi.mocked(fetchMessagePage).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("ConversationPane: indicador do agente", () => {
  it("mostra o indicador da leitura da conversa", () => {
    render(pane([{ pedido_id: "r1", agente: assistente }]));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });

  it("o evento verdadeiro mostra e o falso esconde", () => {
    render(pane());
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    responding(true);
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    responding(false, "r9");
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    responding(false);
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("a mensagem do bot esconde", () => {
    render(pane());
    responding(true);
    receive(message("m2", ana, 1));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    receive(botMessage("m3", 2));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("some aos 2 minutos", () => {
    vi.useFakeTimers();
    render(pane([{ pedido_id: "r1", agente: assistente }]));
    act(() => void vi.advanceTimersByTime(119_000));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
  });

  it("o agente toma o lugar do digitando das pessoas", () => {
    render(pane());
    personTyping();
    responding(true);
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    expect(screen.queryByText("@bia está digitando")).not.toBeInTheDocument();
    responding(false);
    expect(screen.getByText("@bia está digitando")).toBeInTheDocument();
  });

  it("evento de outra conversa não muda nada", () => {
    render(pane());
    responding(true, "r1", "c2");
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    responding(true);
    responding(false, "r1", "c2");
    receive(botMessage("m9", 3, "c2"));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
    expect(screen.queryByText(REPLIED)).not.toBeInTheDocument();
  });

  it("a releitura da conversa troca os pedidos: o evento perdido na queda é corrigido", () => {
    const { rerender } = render(pane([]));
    responding(true);
    rerender(pane([]));
    expect(screen.queryByText(TYPING)).not.toBeInTheDocument();
    rerender(pane([{ pedido_id: "r2", agente: assistente }]));
    expect(screen.getByText(TYPING)).toBeInTheDocument();
  });
});

describe("ConversationPane: anúncios do agente", () => {
  it("o indicador fica na região educada", () => {
    render(pane());
    const regions = screen.getAllByRole("status");
    responding(true);
    const region = screen.getByText(TYPING).closest("[role=status]");
    expect(region).toHaveAttribute("aria-live", "polite");
    // A região já estava na tela antes do texto: é isso que faz o leitor de tela anunciar.
    expect(regions).toContain(region);
  });

  it("anuncia a chegada da resposta do agente", () => {
    render(pane());
    const regions = screen.getAllByRole("status");
    responding(true);
    receive(botMessage("m2", 1));
    const region = screen.getByText(REPLIED);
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
    const user = userEvent.setup();
    vi.mocked(sendMessageAction).mockResolvedValue({
      status: "sent",
      message: message("m3", ana, 2),
      agentesDesconectados: [],
      pedidosRecusados: [],
    });
    vi.mocked(fetchMessagePage).mockResolvedValue({ mensagens: [{ ...botMessage("m0", 0), criada_em: "2026-11-24T09:00:00.000Z" }], tem_mais: false });
    render(pane([], true));
    receive(message("m2", { id: "p2", nome: "Bia", usuario: "bia" }, 1));
    await user.type(screen.getByRole("textbox", { name: "Mensagem para #geral" }), "oi{Enter}");
    expect(await screen.findByText("texto m3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Carregar mensagens anteriores" }));
    expect(await screen.findByText("texto m0")).toBeInTheDocument();
    expect(screen.queryByText(/respondeu\.$/)).not.toBeInTheDocument();
  });
});
