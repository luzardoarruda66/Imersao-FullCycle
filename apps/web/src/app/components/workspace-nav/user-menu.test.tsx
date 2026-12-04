import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { signOutAction } from "@/app/actions/session";
import { UserMenu } from "./user-menu";

vi.mock("@/app/actions/session", () => ({
  signOutAction: vi.fn(),
  changePasswordAction: vi.fn(),
}));
vi.mock("@/app/actions/profile", () => ({ updateProfileAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ana = { id: "p1", nome: "Ana Souza", usuario: "ana", cargo: null, telefone: null, emoji: null, status: null };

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
