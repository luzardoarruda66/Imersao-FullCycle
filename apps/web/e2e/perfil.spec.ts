import AxeBuilder from "@axe-core/playwright";
import { account, expect, openUserMenu, signIn, test } from "./fixtures";

test.describe("Editar perfil", () => {
  test("pelo menu, só com o teclado, o membro salva o Perfil e o vê na página dele", async ({ page }) => {
    // A conta é só deste cenário, e o nome fica igual: os outros testes procuram as pessoas pelo nome.
    await signIn(page, account("perfil"));
    const status = `Focada ${Date.now().toString(36)}`;

    await openUserMenu(page);
    await page.getByRole("menuitem", { name: "Editar perfil" }).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Editar perfil" });
    await expect(dialog.getByLabel("Nome completo")).toBeFocused();
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    await dialog.getByLabel("Cargo (opcional)").fill("Engenheira");
    await dialog.getByLabel("Telefone (opcional)").fill("+55 11 98888-0001");
    // Um emoji pelo teclado: o grupo é uma parada do Tab, e as setas andam nele.
    const group = dialog.getByRole("radiogroup", { name: /^Status/ });
    await dialog.getByLabel("Telefone (opcional)").press("Tab");
    await expect(group.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Home");
    // O grupo move o foco num passo seguinte ao da tecla: a próxima seta espera ele chegar.
    await expect(group.getByRole("radio", { name: "Balão de conversa" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(group.getByRole("radio", { name: "Fones de ouvido" })).toBeFocused();
    if (!(await group.getByRole("radio", { name: "Fones de ouvido" }).isChecked())) await page.keyboard.press("Enter");
    await dialog.getByLabel("Mensagem de status (opcional)").fill(status);
    await dialog.getByLabel("Mensagem de status (opcional)").press("Enter");
    await expect(page.getByText("Perfil atualizado", { exact: true })).toBeVisible();
    await expect(dialog).toBeHidden();

    await openUserMenu(page);
    await page.getByRole("menuitem", { name: "Perfil", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: "Perfil" })).toBeVisible();
    await expect(page.getByRole("definition")).toHaveText(["Engenheira", "+55 11 98888-0001", `🎧 ${status}`]);
  });
});
