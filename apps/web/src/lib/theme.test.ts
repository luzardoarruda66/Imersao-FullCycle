import { applyStoredTheme, THEME_SCRIPT, toggleTheme } from "./theme";

const root = document.documentElement;
const systemDark = (dark: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: dark && query === "(prefers-color-scheme: dark)" }));
/** O script do `<head>`, executado como o navegador o executaria. */
const runScript = () => new Function(THEME_SCRIPT)();

describe("tema", () => {
  beforeEach(() => {
    for (const name of ["tema", "outro"]) document.cookie = `${name}=; path=/; max-age=0`;
    delete root.dataset.theme;
    systemDark(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sem escolha, o html fica sem data-theme e segue o sistema", () => {
    runScript();
    applyStoredTheme();
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("o script aplica a escolha gravada, mesmo entre outros cookies", () => {
    document.cookie = "outro=1; path=/";
    document.cookie = "tema=dark; path=/";
    runScript();
    expect(root.dataset.theme).toBe("dark");
  });

  it("ignora um valor que não é claro nem escuro", () => {
    document.cookie = "tema=darkness; path=/";
    runScript();
    applyStoredTheme();
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it.each([
    [false, "dark", "light"],
    [true, "light", "dark"],
  ])("com o sistema escuro=%s, o primeiro clique grava %s e o segundo %s", (dark, first, second) => {
    systemDark(dark);
    toggleTheme();
    expect([root.dataset.theme, document.cookie]).toEqual([first, `tema=${first}`]);
    toggleTheme();
    expect([root.dataset.theme, document.cookie]).toEqual([second, `tema=${second}`]);
  });
});
