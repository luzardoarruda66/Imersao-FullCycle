import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeToggle } from "./theme-toggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    document.cookie = "tema=; path=/; max-age=0";
    delete document.documentElement.dataset.theme;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("alterna e grava a escolha só pelo teclado", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.tab();
    expect(screen.getByRole("button", { name: /Usar tema/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toBe("tema=dark");
    await user.keyboard(" ");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("ao montar, repõe a escolha gravada", () => {
    document.cookie = "tema=dark; path=/";
    render(<ThemeToggle />);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
