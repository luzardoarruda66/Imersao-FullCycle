import AxeBuilder from "@axe-core/playwright";
import { account, createChannel, expect, openSession, submitMessage, test } from "./fixtures";

test.describe("Atividade", () => {
  test("a menção num canal aparece em Atividade, nas abas, pelo teclado", async ({ browser }) => {
    const [author, mentioned] = await Promise.all([openSession(browser, account("canais-a")), openSession(browser, account("canais-b"))]);
    const stamp = Date.now().toString(36);
    const channel = `atividade-${stamp}`;
    await createChannel(author, channel, "Público");
    const text = `oi @e2e-canais-b ${stamp}`;
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(text);
    await submitMessage(author);
    await expect(author.getByRole("main").getByRole("listitem").filter({ hasText: `@e2e-canais-b ${stamp}` })).toBeVisible();

    const rail = mentioned.getByRole("navigation", { name: "Seções" });
    await rail.getByRole("link", { name: "Atividade" }).press("Enter");
    await expect(mentioned.getByRole("heading", { level: 1, name: "Atividade" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Atividade" })).toHaveAttribute("aria-current", "page");
    const item = mentioned.getByRole("list", { name: "Notificações" }).getByRole("link", { name: new RegExp(`oi .*${stamp}$`) });
    await expect(item).toHaveAccessibleName(new RegExp(`^Não lida: E2E canais-a mencionou você em #${channel}`));
    await expect(rail.getByRole("link", { name: /^Atividade ?, .*não lidas?$/ })).toBeVisible();
    await expect(mentioned.getByRole("tab", { name: /^Menções ?, .*não lidas?$/ })).toBeVisible();

    // Uma menção nova aparece sem recarregar.
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(`de novo @e2e-canais-b ${stamp}b`);
    await submitMessage(author);
    await expect(mentioned.getByRole("list", { name: "Notificações" }).getByRole("link", { name: new RegExp(`de novo .*${stamp}b`) })).toBeVisible();
    expect((await new AxeBuilder({ page: mentioned }).analyze()).violations).toEqual([]);

    await mentioned.getByRole("tab", { name: /^Todas/ }).focus();
    await mentioned.keyboard.press("ArrowRight");
    await expect(mentioned).toHaveURL(/\/atividade\?aba=mencoes$/);
    await expect(item).toBeVisible();
    await mentioned.keyboard.press("ArrowRight");
    await expect(mentioned.getByRole("tab", { name: /^Mensagens diretas/ })).toHaveAttribute("aria-selected", "true");
    await expect(item).toBeHidden();
    await mentioned.keyboard.press("ArrowRight");
    await expect(mentioned.getByRole("heading", { name: "Nenhuma tarefa delegada" })).toBeVisible();
    expect((await new AxeBuilder({ page: mentioned }).analyze()).violations).toEqual([]);

    await mentioned.getByRole("tab", { name: /^Todas/ }).click();
    await item.press("Enter");
    await expect(mentioned).toHaveURL(/\/conversas\/[0-9a-f-]+\?mensagem=/);
    await expect(mentioned.getByRole("heading", { level: 1, name: channel })).toBeVisible();

    await Promise.all([author, mentioned].map((page) => page.context().close()));
  });
});
