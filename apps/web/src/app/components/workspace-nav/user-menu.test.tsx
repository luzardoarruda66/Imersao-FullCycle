import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { setPresenceAction, signOutAction } from "@/app/actions/session";
import { applyPresence, clearPresence } from "@/lib/presence";
import { UserMenu } from "./user-menu";

vi.mock("@/app/actions/session", () => ({
  signOutAction: vi.fn(),
  setPresenceAction: vi.fn(),
  changePasswordAction: vi.fn(),
}));
vi.mock("@/app/actions/profile", () => ({ updateProfileAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ana = { id: "p1", nome: "Ana Souza", usuario: "ana", cargo: null, telefone: null, emoji: null, status: null };

describe("UserMenu e a presença", () => {
  afterEach(() => act(() => clearPresence()));

  const open = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /Menu do usuário/ }));

  it.each([
    [false, "online", "Disponível", "Definir como ausente", true],
    [true, "ausente", "Ausente", "Definir como disponível", false],
  ] as const)("com a marca %s, diz a presença e oferece o contrário, pelo teclado", async (markedAway, presenca, label, item, sent) => {
    const user = userEvent.setup();
    render(<UserMenu profile={{ ...ana, presenca }} markedAway={markedAway} />);
    screen.getByRole("button", { name: /Menu do usuário/ }).focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: item })).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(setPresenceAction).toHaveBeenCalledWith(sent));
  });

  it("a marca feita em outra aba muda o item, e a falha aparece no aviso", async () => {
    vi.mocked(setPresenceAction).mockResolvedValue({ error: "Não deu." });
    const user = userEvent.setup();
    render(<UserMenu profile={{ ...ana, presenca: "online" }} />);
    act(() => applyPresence(ana.id, "ausente"));
    await open(user);
    await user.click(await screen.findByRole("menuitem", { name: "Definir como disponível" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não deu."));
  });
});

describe("UserMenu", () => {
  it("leva ao próprio Perfil e abre Editar perfil", async () => {
    const user = userEvent.setup();
    render(<UserMenu profile={ana} />);
    await user.click(screen.getByRole("button", { name: /Menu do usuário/ }));
    expect(await screen.findByRole("menuitem", { name: "Perfil" })).toHaveAttribute("href", "/pessoas/p1");
    await user.click(screen.getByRole("menuitem", { name: "Editar perfil" }));
    expect(await screen.findByRole("dialog", { name: "Editar perfil" })).toBeInTheDocument();
  });

  it("abre pelo avatar e mostra o nome, 'Trocar senha' e 'Sair do Full Cycle'", async () => {
    const user = userEvent.setup();
    render(<UserMenu profile={ana} />);
    await user.click(screen.getByRole("button", { name: "Menu do usuário, Ana Souza" }));
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Trocar senha" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sair do Full Cycle" })).toBeInTheDocument();
  });

  it("abre o menu e sai só com o teclado", async () => {
    const user = userEvent.setup();
    render(<UserMenu profile={ana} />);
    screen.getByRole("button", { name: /Menu do usuário/ }).focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{End}{Enter}");
    await waitFor(() => expect(signOutAction).toHaveBeenCalled());
  });

  it("com a API fora do ar, sair avisa o erro e a pessoa continua logada", async () => {
    vi.mocked(signOutAction).mockResolvedValueOnce({ error: "Não foi possível sair agora." });
    const user = userEvent.setup();
    render(<UserMenu profile={ana} />);
    await user.click(screen.getByRole("button", { name: /Menu do usuário/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Sair do Full Cycle" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não foi possível sair agora."));
  });

  it("'Trocar senha' abre o diálogo sem sair da tela", async () => {
    const user = userEvent.setup();
    render(<UserMenu profile={ana} />);
    await user.click(screen.getByRole("button", { name: /Menu do usuário/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Trocar senha" }));
    expect(await screen.findByRole("dialog", { name: "Trocar senha" })).toBeInTheDocument();
  });
});
