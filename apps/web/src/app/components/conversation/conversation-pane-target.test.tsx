import type { ChatMessage } from "chat-events";
import { render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { fetchMessagePage } from "@/lib/reading";
import { ConversationPane } from "./conversation-pane";

vi.mock("@/app/actions/conversations", () => ({
  markReadAction: vi.fn(async () => ({ ok: true })),
  editMessageAction: vi.fn(),
  deleteMessageAction: vi.fn(),
  sendMessageAction: vi.fn(),
}));
vi.mock("@/lib/realtime/realtime", () => ({ getRealtimeClient: () => ({ subscribe: () => () => {}, sendTyping: vi.fn() }) }));
vi.mock("@/lib/reading", async (original) => ({ ...(await original<typeof import("@/lib/reading")>()), fetchMessagePage: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const older = vi.mocked(fetchMessagePage);

const message = (id: string, minute: number): ChatMessage => ({
  id,
  conversa_id: "c",
  autor: { id: "p", nome: "Ana", usuario: "ana" },
  texto: `texto ${id}`,
  criada_em: `2026-01-01T12:${String(minute).padStart(2, "0")}:00.000Z`,
  mencoes: [],
  citacao: null,
  editada_em: null,
  apagada: false,
});

const open = (target: string, hasMore: boolean) =>
  render(
    <ConversationPane conversationId="c" placeholder="Mensagem" initialMessages={[message("m3", 3), message("m4", 4)]} initialHasMore={hasMore} intro={null} targetMessageId={target} />,
  );
const item = (id: string) => document.getElementById(`mensagem-${id}`)!;

describe("ConversationPane, mensagem de destino", () => {
  beforeEach(() => {
    older.mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("destaca e foca a que já está carregada, sem pedir histórico", async () => {
    open("m3", true);
    await waitFor(() => expect(item("m3")).toHaveFocus());
    expect(item("m3")).toHaveAttribute("data-destacada");
    expect(item("m4")).not.toHaveAttribute("data-destacada");
    expect(older).not.toHaveBeenCalled();
  });

  it("carrega o histórico página a página até achá-la", async () => {
    older.mockResolvedValueOnce({ mensagens: [message("m2", 2)], tem_mais: true }).mockResolvedValueOnce({ mensagens: [message("m1", 1)], tem_mais: false });
    open("m1", true);
    await waitFor(() => expect(item("m1")).toHaveFocus());
    expect(older.mock.calls.map(([, before]) => before)).toEqual(["m3", "m2"]);
  });

  it("avisa quando a mensagem não existe mais", async () => {
    older.mockResolvedValue({ mensagens: [], tem_mais: false });
    open("sumiu", true);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Essa mensagem não existe mais"));
    expect(screen.getByText("texto m4")).toBeInTheDocument();
  });
});
