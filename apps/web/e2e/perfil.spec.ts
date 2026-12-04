import AxeBuilder from "@axe-core/playwright";
import { account, expect, openSession, openUserMenu, signIn, submitMessage, test } from "./fixtures";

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

  test("o nome e o emoji novos chegam a outra pessoa sem recarregar", async ({ browser }) => {
    const [editor, viewer] = await Promise.all([openSession(browser, account("perfil")), openSession(browser, account("link"))]);

    await viewer.getByRole("button", { name: "Nova conversa" }).first().click();
    await viewer.getByRole("searchbox", { name: "Buscar por nome ou @usuário" }).fill("e2e-perfil");
    await viewer.getByRole("list", { name: "Pessoas" }).getByRole("button").first().click();
    await viewer.waitForURL(/\/conversas\/[0-9a-f-]+$/);
    await editor.goto(new URL(viewer.url()).pathname);
    const text = `oi ${Date.now().toString(36)}`;
    await editor.getByRole("textbox", { name: /^Mensagem para/ }).fill(text);
    await submitMessage(editor);
    await expect(viewer.getByText(text)).toBeVisible();

    const name = `E2E perfil ${Date.now().toString(36)}`;
    await openUserMenu(editor);
    await editor.getByRole("menuitem", { name: "Editar perfil" }).click();
    const dialog = editor.getByRole("dialog", { name: "Editar perfil" });
    await dialog.getByLabel("Nome completo").fill(name);
    const palm = dialog.getByRole("radio", { name: "Palmeira" });
    if (!(await palm.isChecked())) await palm.click();
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(dialog).toBeHidden();

    await expect(viewer.getByRole("heading", { level: 1, name: new RegExp(name) })).toBeVisible();
    await expect(viewer.getByRole("navigation", { name: "Lista de conversas" }).getByRole("link", { name: new RegExp(`${name}.*Palmeira`) })).toBeVisible();
    const message = viewer.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByText(name, { exact: true })).toBeVisible();
    await expect(message.getByRole("img", { name: "Palmeira" })).toBeVisible();
    expect((await new AxeBuilder({ page: viewer }).analyze()).violations).toEqual([]);

    // A busca de pessoas, que passa pelo BFF, mostra o mesmo emoji e a presença.
    await viewer.getByRole("button", { name: "Nova conversa" }).first().click();
    await viewer.getByRole("searchbox", { name: "Buscar por nome ou @usuário" }).fill("e2e-perfil");
    const found = viewer.getByRole("list", { name: "Pessoas" }).getByRole("listitem").filter({ hasText: "@e2e-perfil" });
    await expect(found.getByRole("img", { name: "Palmeira" })).toBeVisible();
    await expect(found.getByRole("img", { name: "Disponível" })).toBeVisible();
    await viewer.keyboard.press("Escape");

    // O nome volta ao da conta: os outros cenários e as próximas rodadas contam com ele.
    await openUserMenu(editor);
    await editor.getByRole("menuitem", { name: "Editar perfil" }).click();
    await dialog.getByLabel("Nome completo").fill("E2E perfil");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(viewer.getByRole("heading", { level: 1, name: /^E2E perfil Disponível Palmeira$/ })).toBeVisible();

    await Promise.all([editor.context().close(), viewer.context().close()]);
  });

  test("quem fecha a última aba fica ausente para os outros depois da espera, e recarregar não pisca", async ({ browser }) => {
    test.slow();
    const [someone, viewer] = await Promise.all([openSession(browser, account("perfil")), openSession(browser, account("link"))]);
    await viewer.getByRole("button", { name: "Nova conversa" }).first().click();
    await viewer.getByRole("searchbox", { name: "Buscar por nome ou @usuário" }).fill("e2e-perfil");
    await viewer.getByRole("list", { name: "Pessoas" }).getByRole("button").first().click();
    await viewer.waitForURL(/\/conversas\/[0-9a-f-]+$/);
    const header = viewer.getByRole("heading", { level: 1 });
    await expect(header.getByRole("img", { name: "Disponível" })).toBeVisible();
    // A própria pessoa se vê disponível no trilho.
    await expect(viewer.getByRole("navigation", { name: "Seções" }).getByRole("img", { name: "Disponível" })).toBeVisible();

    await someone.reload();
    await expect(someone.getByRole("navigation", { name: "Seções" }).getByRole("img", { name: "Disponível" })).toBeVisible();
    await expect(header.getByRole("img", { name: "Disponível" })).toBeVisible();

    await someone.context().close();
    // A espera é de 30 s.
    await expect(header.getByRole("img", { name: "Ausente" })).toBeVisible({ timeout: 45_000 });
    await expect(viewer.getByRole("navigation", { name: "Lista de conversas" }).getByRole("link", { name: /Ausente.*E2E perfil/ })).toBeVisible();
    expect((await new AxeBuilder({ page: viewer }).analyze()).violations).toEqual([]);

    await viewer.context().close();
  });

  test("a marca de ausente, pelo teclado, vale para os outros, sobrevive a sair e entrar e se desfaz", async ({ browser }) => {
    const [someone, viewer] = await Promise.all([openSession(browser, account("perfil")), openSession(browser, account("link"))]);
    await viewer.getByRole("button", { name: "Nova conversa" }).first().click();
    await viewer.getByRole("searchbox", { name: "Buscar por nome ou @usuário" }).fill("e2e-perfil");
    await viewer.getByRole("list", { name: "Pessoas" }).getByRole("button").first().click();
    await viewer.waitForURL(/\/conversas\/[0-9a-f-]+$/);
    const header = viewer.getByRole("heading", { level: 1 });
    await expect(header.getByRole("img", { name: "Disponível" })).toBeVisible();

    const rail = someone.getByRole("navigation", { name: "Seções" });
    await openUserMenu(someone);
    await expect(someone.getByRole("menu").getByText("Disponível", { exact: true })).toBeVisible();
    await someone.getByRole("menuitem", { name: "Definir como ausente" }).press("Enter");
    await expect(header.getByRole("img", { name: "Ausente" })).toBeVisible();
    await expect(rail.getByRole("img", { name: "Ausente" })).toBeVisible();

    await openUserMenu(someone);
    await someone.getByRole("menuitem", { name: "Sair do Full Cycle" }).click();
    await signIn(someone, account("perfil"));
    await expect(rail.getByRole("img", { name: "Ausente" })).toBeVisible();
    await openUserMenu(someone);
    // A página inteira com o menu aberto. A regra `region` (boa prática, fora do WCAG) acusaria o menu, montado no `body`.
    await expect(someone.getByRole("menu")).toHaveCSS("opacity", "1");
    expect((await new AxeBuilder({ page: someone }).disableRules(["region"]).analyze()).violations).toEqual([]);
    await someone.getByRole("menuitem", { name: "Definir como disponível" }).press("Enter");
    await expect(header.getByRole("img", { name: "Disponível" })).toBeVisible();

    await Promise.all([someone, viewer].map((page) => page.context().close()));
  });
});
