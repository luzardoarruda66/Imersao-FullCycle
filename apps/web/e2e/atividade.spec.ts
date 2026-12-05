import AxeBuilder from "@axe-core/playwright";
import { account, createChannel, expect, openSession, submitMessage, test } from "./fixtures";

test.describe("Atividade", () => {
  test("a menção num canal aparece em Atividade, nas abas, pelo teclado", async ({ browser }) => {
    // Duas pessoas, o fluxo inteiro de Atividade e o axe em cada tela: não cabe no tempo de um teste comum.
    test.slow();
    const [author, mentioned] = await Promise.all([openSession(browser, account("canais-a")), openSession(browser, account("canais-b"))]);
    // Os avisos entram e se abrem em pilha esmaecendo, o que o axe mediria como contraste baixo; sem movimento, o Sonner não anima.
    await mentioned.emulateMedia({ reducedMotion: "reduce" });
    const stamp = Date.now().toString(36);
    const channel = `atividade-${stamp}`;
    await createChannel(author, channel, "Público");
    const text = `oi @e2e-canais-b ${stamp}`;
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(text);
    await submitMessage(author);
    await expect(author.getByRole("main").getByRole("listitem").filter({ hasText: `@e2e-canais-b ${stamp}` })).toBeVisible();

    const rail = mentioned.getByRole("navigation", { name: "Seções" });
    await expect(rail.getByRole("link", { name: /^Atividade/ })).toBeVisible();
    await rail.getByRole("link", { name: "Atividade" }).press("Enter");
    await expect(mentioned.getByRole("heading", { level: 1, name: "Atividade" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Atividade" })).toHaveAttribute("aria-current", "page");
    const item = mentioned.getByRole("list", { name: "Notificações" }).getByRole("link", { name: new RegExp(`oi .*${stamp}$`) });
    await expect(item).toHaveAccessibleName(new RegExp(`^Não lida: E2E canais-a mencionou você em #${channel}`));
    await expect(rail.getByRole("link", { name: /^Atividade ?, .*não lidas?$/ })).toBeVisible();
    await expect(mentioned.getByRole("tab", { name: /^Menções ?, .*não lidas?$/ })).toBeVisible();

    // Uma menção nova aparece sem recarregar, com o alerta na tela.
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(`de novo @e2e-canais-b ${stamp}b`);
    await submitMessage(author);
    const alert = mentioned.getByRole("listitem").filter({ hasText: `de novo @e2e-canais-b ${stamp}b` }).filter({ has: mentioned.getByRole("button", { name: "Abrir" }) });
    await expect(alert).toContainText(`E2E canais-a mencionou você em #${channel}`);
    // O ponteiro sobre o aviso segura o tempo dele.
    await alert.hover();
    await expect(alert).toHaveCSS("opacity", "1");
    expect((await new AxeBuilder({ page: mentioned }).analyze()).violations).toEqual([]);
    await mentioned.mouse.move(0, 0);
    await expect(alert).toHaveCount(0, { timeout: 10_000 });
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
    // A leitura da conversa é registrada depois de uma espera curta: sair antes dela não lê nada.
    const conversationRead = mentioned.waitForResponse(
      (response) => response.url().includes("/conversas/") && response.request().method() === "POST" && "next-action" in response.request().headers(),
    );
    await item.press("Enter");
    await expect(mentioned).toHaveURL(/\/conversas\/[0-9a-f-]+\?mensagem=/);
    await expect(mentioned.getByRole("heading", { level: 1, name: channel })).toBeVisible();
    // A conversa abre na mensagem, destacada e com o foco.
    await expect(mentioned.getByRole("main").getByRole("listitem").filter({ hasText: `oi @e2e-canais-b ${stamp}` }).first()).toBeFocused();

    // Clicada e lida a conversa, nenhuma das duas continua não lida.
    await conversationRead;
    await rail.getByRole("link", { name: /^Atividade/ }).click();
    const mine = mentioned.getByRole("list", { name: "Notificações" }).getByRole("link", { name: new RegExp(stamp) });
    await expect(mine).toHaveCount(2);
    await expect(mine.filter({ hasText: "Não lida" })).toHaveCount(0);

    // "Abrir" no alerta leva à mensagem e a marca como lida.
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(`abre @e2e-canais-b ${stamp}d`);
    await submitMessage(author);
    await mentioned.getByRole("button", { name: "Abrir" }).press("Enter");
    await expect(mentioned.getByRole("main").getByRole("listitem").filter({ hasText: `${stamp}d` })).toBeFocused();
    await rail.getByRole("link", { name: /^Atividade/ }).click();
    await expect(mine.filter({ hasText: "Não lida" })).toHaveCount(0);

    // "Marcar tudo como lido", pelo teclado, zera o trilho e as abas.
    await author.getByRole("textbox", { name: /^Mensagem para/ }).fill(`mais uma @e2e-canais-b ${stamp}c`);
    await submitMessage(author);
    const markAll = mentioned.getByRole("button", { name: "Marcar tudo como lido" });
    await expect(mine).toHaveCount(4);
    await expect(markAll).toBeEnabled();
    await markAll.press("Enter");
    await expect(markAll).toBeDisabled();
    await expect(rail.getByRole("link", { name: "Atividade", exact: true })).toBeVisible();
    await expect(mine.filter({ hasText: "Não lida" })).toHaveCount(0);
    // Marcar tudo recolhe os alertas.
    await expect(mentioned.getByRole("button", { name: "Abrir" })).toHaveCount(0);
    expect((await new AxeBuilder({ page: mentioned }).analyze()).violations).toEqual([]);

    // Apagar a mensagem leva a notificação embora, sem recarregar.
    const sent = author.getByRole("main").getByRole("listitem").filter({ hasText: `${stamp}c` });
    await sent.hover();
    await sent.getByRole("button", { name: "Mais ações" }).click();
    await author.getByRole("menuitem", { name: "Apagar" }).click();
    await author.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
    await expect(mine).toHaveCount(3);

    // O menu do usuário liga o aviso do navegador, que pede a permissão; a escolha vale ao reabrir. O Chromium sem tela
    // recusa a permissão de verdade, então a API é trocada por uma que a concede.
    await mentioned.evaluate(() =>
      Object.defineProperty(window, "Notification", { configurable: true, value: { permission: "granted", requestPermission: async () => "granted" } }),
    );
    await mentioned.getByRole("button", { name: /Menu do usuário/ }).click();
    await mentioned.getByRole("menuitem", { name: /notificações do navegador/ }).click();
    await mentioned.getByRole("button", { name: /Menu do usuário/ }).click();
    await expect(mentioned.getByRole("menuitem", { name: "Desativar notificações do navegador" })).toBeVisible();
    expect((await new AxeBuilder({ page: mentioned }).disableRules(["region"]).analyze()).violations).toEqual([]);

    await Promise.all([author, mentioned].map((page) => page.context().close()));
  });
});
