import type { Notification } from "chat-events";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/app/components/ui/dropdown-menu";
import { browserNotifications, notificationsEnabled, setNotificationsEnabled, type BrowserNotifications, type BrowserPermission } from "@/lib/browser-notifications";
import { BrowserNotificationsItem } from "./browser-notifications-item";
import { BrowserNotifier } from "./browser-notifier";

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

const fake = (initial: BrowserPermission | undefined, answer: BrowserPermission = "granted") => {
  const state = { permission: initial, otherTabVisible: false };
  const close = vi.fn();
  const browser = {
    permission: () => state.permission,
    requestPermission: vi.fn(async () => (state.permission = answer)),
    show: vi.fn<BrowserNotifications["show"]>(() => ({ close })),
    setVisible: vi.fn(),
    anyTabVisible: vi.fn(async () => state.otherTabVisible),
  } satisfies BrowserNotifications;
  return { state, close, browser };
};

const notification = (id: string, extra: Partial<Notification> = {}): Notification => ({
  id,
  tipo: "mensagem",
  mencao: false,
  direta: true,
  conversa: { id: "c1", tipo: "direta", nome: "Rafael" },
  mensagem_id: "m1",
  autor: { id: "p", nome: "Rafael", usuario: "rafael" },
  trecho: "oi",
  criada_em: "2026-01-01T12:00:00.000Z",
  lida: false,
  ...extra,
});
const emit = (type: string, dados: unknown) => act(async () => realtime.listeners.get(type)!({ dados }));
const openMenu = async (browser: BrowserNotifications) => {
  const view = render(
    <DropdownMenu>
      <DropdownMenuTrigger>menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <BrowserNotificationsItem browser={browser} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  await userEvent.click(screen.getByRole("button", { name: "menu" }));
  return view;
};

describe("aviso do navegador", () => {
  beforeEach(() => {
    window.localStorage.clear();
    navigation.push.mockReset();
    action.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("o menu liga pedindo a permissão só então, grava a escolha e desliga", async () => {
    const { browser } = fake("default");
    const first = await openMenu(browser);
    expect(browser.requestPermission).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("menuitem", { name: "Ativar notificações do navegador" }));
    await waitFor(() => expect(notificationsEnabled()).toBe(true));
    first.unmount();
    await openMenu(browser);
    await userEvent.click(screen.getByRole("menuitem", { name: "Desativar notificações do navegador" }));
    expect(notificationsEnabled()).toBe(false);
  });

  it("bloqueadas: explica, e continua desligado", async () => {
    const { browser } = fake("denied", "denied");
    setNotificationsEnabled(true);
    await openMenu(browser);
    const item = screen.getByRole("menuitem", { name: /Ativar notificações do navegador\s*Bloqueadas neste navegador/ });
    await userEvent.click(item);
    await waitFor(() => expect(notificationsEnabled()).toBe(false));
  });

  it("sem suporte: o item aparece desabilitado", async () => {
    await openMenu(fake(undefined).browser);
    expect(screen.getByRole("menuitem", { name: "Navegador sem suporte a notificações" })).toHaveAttribute("aria-disabled", "true");
  });

  it("avisa com nenhuma aba à vista, com o id na tag; o clique abre a mensagem e a marca como lida", async () => {
    const { browser, close } = fake("granted");
    setNotificationsEnabled(true);
    render(<BrowserNotifier browser={browser} />);
    await emit("notificacao_criada", { notificacao: notification("n1") });
    expect(browser.show).toHaveBeenCalledWith("Rafael enviou uma mensagem direta", expect.objectContaining({ body: "oi", tag: "n1" }));
    act(() => browser.show.mock.calls[0]![1].onClick());
    expect(navigation.push).toHaveBeenCalledWith("/conversas/c1?mensagem=m1");
    expect(action).toHaveBeenCalledWith("n1");
    await emit("notificacoes_lidas", { ids: ["n1"] });
    expect(close).toHaveBeenCalled();
  });

  it("não avisa desligado, sem permissão, com alguma aba à vista ou para a que chega lida", async () => {
    const { browser, state } = fake("granted");
    render(<BrowserNotifier browser={browser} />);
    await emit("notificacao_criada", { notificacao: notification("desligado") });
    setNotificationsEnabled(true);
    state.permission = "denied";
    await emit("notificacao_criada", { notificacao: notification("sem-permissao") });
    state.permission = "granted";
    state.otherTabVisible = true;
    await emit("notificacao_criada", { notificacao: notification("outra-aba") });
    state.otherTabVisible = false;
    await emit("notificacao_criada", { notificacao: notification("lida", { lida: true }) });
    expect(browser.show).not.toHaveBeenCalled();
  });

  it("diz às outras abas quando esta aparece e some", () => {
    const { browser } = fake("granted");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const view = render(<BrowserNotifier browser={browser} />);
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(browser.setVisible.mock.calls).toEqual([[true], [false]]);
    view.unmount();
    visibility.mockRestore();
  });

  it("a aba à vista segura a trava compartilhada, e a escondida a solta e pergunta pelas outras", async () => {
    const held: string[] = [];
    vi.stubGlobal("navigator", {
      locks: {
        request: async (name: string, _options: unknown, run: () => Promise<void>) => {
          held.push(name);
          await run();
          held.splice(held.indexOf(name), 1);
        },
        query: async () => ({ held: held.map((name) => ({ name })) }),
      },
    });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    browserNotifications.setVisible(true);
    browserNotifications.setVisible(true);
    expect(held).toHaveLength(1);
    expect(await browserNotifications.anyTabVisible()).toBe(true);
    browserNotifications.setVisible(false);
    await waitFor(() => expect(held).toHaveLength(0));
    expect(await browserNotifications.anyTabVisible()).toBe(false);
    vi.restoreAllMocks();
  });
});
