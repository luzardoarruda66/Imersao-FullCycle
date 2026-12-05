import type { Notification } from "chat-events";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { Toaster } from "@/app/components/ui/toaster";
import { ActivityAlerts } from "./activity-alerts";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
const action = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/app/actions/notifications", () => ({ markNotificationReadAction: action }));
const realtime = vi.hoisted(() => ({ listeners: new Map<string, (event: unknown) => void>() }));
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (type: string, listener: (event: unknown) => void) => {
      realtime.listeners.set(type, listener);
      return () => {};
    },
  }),
}));

const notification = (id: string, extra: Partial<Notification> = {}): Notification => ({
  id,
  tipo: "mensagem",
  mencao: true,
  direta: false,
  conversa: { id: "c1", tipo: "canal_publico", nome: "geral" },
  mensagem_id: "m1",
  autor: { id: "p", nome: "Rafael", usuario: "rafael" },
  trecho: `trecho ${id}`,
  criada_em: "2026-01-01T12:00:00.000Z",
  lida: false,
  ...extra,
});
const emit = (type: string, dados: unknown) => act(() => realtime.listeners.get(type)!({ dados }));
const arrive = (id: string, extra?: Partial<Notification>) => emit("notificacao_criada", { notificacao: notification(id, extra) });
const open = () =>
  render(
    <>
      <ActivityAlerts />
      <Toaster />
    </>,
  );

describe("ActivityAlerts", () => {
  beforeEach(() => {
    navigation.push.mockReset();
    action.mockClear();
    window.history.pushState({}, "", "/");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    // Os avisos do Sonner são globais: não passam de um teste para o outro.
    act(() => void toast.dismiss());
  });

  it("mostra autor, conversa e trecho; Abrir, pelo teclado, leva à mensagem e marca como lida", async () => {
    open();
    arrive("n1");
    expect(await screen.findByText("Rafael mencionou você em #geral")).toBeInTheDocument();
    expect(screen.getByText("trecho n1")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Notifications/ })).toHaveAttribute("aria-live", "polite");
    screen.getByRole("button", { name: "Abrir" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(navigation.push).toHaveBeenCalledWith("/conversas/c1?mensagem=m1");
    expect(action).toHaveBeenCalledWith("n1");
  });

  it("depois de Abrir, o foco que a tela de destino põe fica lá", async () => {
    render(
      <>
        <button type="button">antes</button>
        <button type="button">destino</button>
        <ActivityAlerts />
        <Toaster />
      </>,
    );
    arrive("f");
    const openButton = await screen.findByRole("button", { name: "Abrir" });
    screen.getByRole("button", { name: "antes" }).focus();
    openButton.focus();
    await userEvent.keyboard("{Enter}");
    screen.getByRole("button", { name: "destino" }).focus();
    expect(screen.getByRole("button", { name: "destino" })).toHaveFocus();
  });

  it("sem alerta com a conversa aberta, com a aba escondida ou para a que já chega lida", async () => {
    open();
    window.history.pushState({}, "", "/conversas/c1");
    arrive("a");
    window.history.pushState({}, "", "/conversas/outra");
    arrive("b", { lida: true });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    arrive("c");
    vi.restoreAllMocks();
    arrive("d");
    expect(await screen.findByText("trecho d")).toBeInTheDocument();
    for (const id of ["a", "b", "c"]) expect(screen.queryByText(`trecho ${id}`)).not.toBeInTheDocument();
  });

  it("o alerta sai quando a notificação é lida ou removida", async () => {
    open();
    arrive("x");
    arrive("y");
    await screen.findByText("trecho y");
    emit("notificacoes_lidas", { ids: ["x"] });
    emit("notificacao_removida", { notificacao_id: "y" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Abrir" })).not.toBeInTheDocument());
  });
});
