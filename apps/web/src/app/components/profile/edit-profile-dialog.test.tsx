import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { updateProfileAction } from "@/app/actions/profile";
import type { PersonProfile } from "@/lib/people";
import { EditProfileDialog } from "./edit-profile-dialog";

vi.mock("@/app/actions/profile", () => ({ updateProfileAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
const action = vi.mocked(updateProfileAction);

const profile: PersonProfile = { id: "p1", nome: "Ana", usuario: "ana", cargo: "Designer", telefone: null, emoji: "🎧", status: null };

function setup() {
  const onOpenChange = vi.fn();
  const user = userEvent.setup();
  const view = render(<EditProfileDialog profile={profile} open onOpenChange={onOpenChange} />);
  return { user, onOpenChange, view };
}
const sent = () => Object.fromEntries(action.mock.calls[0]![1]);
const emoji = (name: string) => screen.getByRole("radio", { name });

describe("EditProfileDialog", () => {
  beforeEach(() => action.mockReset());

  it("abre com o Perfil atual, o foco no nome, e salva o que mudou", async () => {
    action.mockResolvedValue({ status: "success" });
    const { user, onOpenChange } = setup();
    const name = screen.getByRole("textbox", { name: "Nome completo" });
    expect(name).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Cargo (opcional)" })).toHaveValue("Designer");
    expect(emoji("Fones de ouvido")).toBeChecked();
    await user.type(name, " Souza");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({ nome: "Ana Souza", cargo: "Designer", telefone: "", emoji: "🎧", status: "" });
  });

  it("escolhe um emoji só, pelo teclado, e um segundo Enter o retira", async () => {
    action.mockResolvedValue({ status: "success" });
    const { user } = setup();
    emoji("Fones de ouvido").focus();
    await user.keyboard("{ArrowRight}{Enter}");
    expect(emoji("Calendário")).toBeChecked();
    expect(emoji("Fones de ouvido")).not.toBeChecked();
    await user.keyboard("{Enter}");
    expect(emoji("Calendário")).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(sent().emoji).toBe("");
  });

  it("mostra o erro junto do campo e o erro geral, sem fechar nem perder o digitado", async () => {
    action.mockResolvedValue({ status: "error", fieldErrors: { nome: "Informe seu nome completo." }, general: "Dados inválidos." });
    const { user, onOpenChange } = setup();
    await user.clear(screen.getByRole("textbox", { name: "Nome completo" }));
    await user.type(screen.getByRole("textbox", { name: "Telefone (opcional)" }), "123{Enter}");
    expect(await screen.findByText("Informe seu nome completo.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nome completo" })).toBeInvalid();
    expect(screen.getByText("Dados inválidos.")).toHaveAttribute("role", "alert");
    expect(screen.getByRole("textbox", { name: "Telefone (opcional)" })).toHaveValue("123");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancelar descarta as alterações", async () => {
    const { user, onOpenChange, view } = setup();
    await user.type(screen.getByRole("textbox", { name: "Nome completo" }), " outra");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(action).not.toHaveBeenCalled();
    view.rerender(<EditProfileDialog profile={profile} open={false} onOpenChange={onOpenChange} />);
    view.rerender(<EditProfileDialog profile={profile} open onOpenChange={onOpenChange} />);
    expect(screen.getByRole("textbox", { name: "Nome completo" })).toHaveValue("Ana");
  });
});
