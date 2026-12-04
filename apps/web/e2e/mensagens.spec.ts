import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { account, createChannel, displayName, expect, openSession, test, submitMessage } from "./fixtures";

// Os cenários reaproveitam as contas de `canais` e `tempo`: uma conta a mais pesa no `limite de membros para o
// "digitando"` (LLD, "Valores e configuração"), que no canal público conta todos os membros do ambiente.

/** Um nome de canal por execução: o banco de desenvolvimento guarda os canais de uma rodada para a outra. */
const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;

const composer = (page: Page) => page.getByRole("textbox", { name: /^Mensagem para/ });
/** A mensagem na lista, pelo texto do corpo dela (o trecho de uma citação não conta). */
const message = (page: Page, text: string | RegExp) =>
  page.locator('li[id^="mensagem-"]').filter({ has: page.locator("p.text-body", { hasText: text }) });
/** O link da conversa na lateral, pelo nome acessível: o nome e, se houver, as contagens por extenso. */
const link = (page: Page, name: string, counts = "") =>
  page.getByRole("link", { name: new RegExp(`^${name}${counts ? `\\s*,\\s*${counts.replace(", ", "\\s*,\\s*")}` : ""}$`) });

async function open(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(composer(page)).toBeVisible();
}

/** Escreve uma mensagem que menciona alguém escolhendo a pessoa na lista de `@`. */
async function sendMentioning(page: Page, before: string, who: string, after: string) {
  const field = composer(page);
  await field.pressSequentially(`${before} @e2e-${who}`);
  await expect(page.getByRole("option", { name: new RegExp(displayName(who)) })).toBeVisible();
  await field.press("Enter");
  await expect(page.getByRole("listbox", { name: "Pessoas para mencionar" })).toHaveCount(0);
  await field.pressSequentially(after);
  await submitMessage(page);
  // O campo só é limpo quando a Server Action volta.
  await expect(field).toHaveValue("");
}

async function chooseAction(item: Locator, action: string) {
  await item.hover();
  await item.getByRole("button", { name: "Mais ações" }).click();
  await item.page().getByRole("menuitem", { name: action }).click();
}

/** Anda com `Tab` (ou `Shift+Tab`) até o foco chegar no alvo: prova que ele é alcançável só pelo teclado. */
async function tabTo(page: Page, target: Locator, { back = false } = {}) {
  await expect(target).toHaveCount(1);
  for (let i = 0; i < 600; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
  }
  throw new Error(`O foco não chegou no alvo por teclado: ${target.toString()}`);
}

/** Anda no menu aberto com a seta até o item e o escolhe com Enter. */
async function chooseByArrows(page: Page, action: string) {
  const item = page.getByRole("menuitem", { name: action });
  // O menu move o foco num passo seguinte ao da tecla: cada seta espera o foco chegar ao próximo item, senão uma
  // seta a mais, ainda na fila numa máquina lenta, passaria do item antes do Enter.
  const focusedItem = () => page.evaluate(() => (document.activeElement?.getAttribute("role") === "menuitem" ? document.activeElement.textContent : null));
  await expect.poll(focusedItem).not.toBeNull();
  for (let i = 0; i < 6; i++) {
    const current = await focusedItem();
    if (current?.trim() === action) break;
    await page.keyboard.press("ArrowDown");
    await expect.poll(focusedItem).not.toBe(current);
  }
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
}

async function expectNoViolations(page: Page, state: string, { portal = false } = {}) {
  // Uma animação de entrada pela metade (opacidade parcial) falsearia o contraste; a cancelada no caminho não importa.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
  // O menu e a dica do Radix são montados no `body`, fora dos marcos da página, e a regra `region` (boa prática, não
  // critério do WCAG) os acusa; só nos estados com eles abertos ela fica de fora.
  const { violations } = await new AxeBuilder({ page }).disableRules(portal ? ["region"] : []).analyze();
  expect(violations, `axe: ${state}`).toEqual([]);
}

test.describe("Menção, citação e edição", () => {
  test("dois membros: a menção soma no contador, a citação leva à original, a edição e a exclusão chegam ao vivo", async ({ browser }) => {
    const name = unique("acoes");
    const away = unique("fora");
    const [ana, bia] = await Promise.all([openSession(browser, account("canais-a")), openSession(browser, account("canais-b"))]);

    await createChannel(ana, name, "Público");
    await createChannel(ana, away, "Público");
    // Bia fica em outro canal: o de teste está fechado para ela, e as contagens aparecem na lateral.
    await open(bia, away);
    await open(ana, name);

    // A lista de `@` com vários resultados rola; as linhas não encolhem para caber (36 px, como no frame).
    await composer(ana).pressSequentially("@e2e");
    const options = ana.getByRole("option");
    await expect(options.nth(8)).toBeAttached();
    expect((await options.first().boundingBox())?.height).toBe(36);
    await composer(ana).fill("");

    // 1. Menção: o contador de menções da outra pessoa sobe.
    await sendMentioning(ana, "veja isto", "canais-b", "por favor");
    const original = "veja isto @e2e-canais-b por favor";
    await expect(link(bia, name, "1 não lida, 1 menção")).toBeVisible();
    await open(bia, name);
    await expect(message(bia, original).getByText("@e2e-canais-b", { exact: true })).toBeVisible();
    await expect(link(bia, name)).toBeVisible();
    // A linha que menciona quem lê fica destacada, e o destaque não derruba o contraste, nos dois temas.
    for (const colorScheme of ["light", "dark"] as const) {
      await bia.emulateMedia({ colorScheme });
      await expectNoViolations(bia, `mensagem que menciona quem lê, tema ${colorScheme}`);
    }

    // 2. Citação: Bia responde citando, Ana vê o trecho e o clique leva à original.
    await chooseAction(message(bia, original), "Citar");
    await expect(bia.getByRole("group", { name: "Citação" })).toContainText(`Citando ${displayName("canais-a")}`);
    await composer(bia).pressSequentially("respondendo");
    await submitMessage(bia);
    const reply = message(ana, "respondendo");
    const quote = reply.getByRole("button", { name: new RegExp(`^Ir para a mensagem de ${displayName("canais-a")}`) });
    await expect(quote).toContainText(original);
    await quote.click();
    await expect(message(ana, original)).toBeFocused();

    // 3. Edição: Bia vê "(editada)" sem recarregar, e o trecho da citação acompanha.
    await chooseAction(message(ana, original), "Editar");
    const editor = ana.getByRole("textbox", { name: "Editar mensagem" });
    await editor.fill("texto corrigido @e2e-canais-b");
    await editor.press("Enter");
    await expect(editor).toHaveCount(0);
    await expect(message(bia, "texto corrigido")).toContainText("(editada)");
    await expect(message(bia, "respondendo").getByRole("button", { name: /^Ir para a mensagem/ })).toContainText("texto corrigido");
    await expect(message(bia, original)).toHaveCount(0);

    // 4. Exclusão de uma mensagem ainda não lida: os contadores de Bia descem.
    await open(bia, away);
    await composer(ana).fill("fica por ler");
    await submitMessage(ana);
    await expect(composer(ana)).toHaveValue("");
    await sendMentioning(ana, "vai sumir", "canais-b", "já");
    await expect(link(bia, name, "2 não lidas, 1 menção")).toBeVisible();
    await chooseAction(message(ana, "vai sumir"), "Apagar");
    await ana.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
    await expect(ana.getByRole("alertdialog")).toHaveCount(0);
    await expect(link(bia, name, "1 não lida")).toBeVisible();

    // 5. Exclusão com a conversa aberta: Bia vê "Mensagem apagada" sem recarregar, e o texto some da citação.
    await open(bia, name);
    await chooseAction(message(ana, "texto corrigido"), "Apagar");
    await ana.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
    await expect(bia.getByRole("log", { name: "Mensagens" }).getByText("texto corrigido")).toHaveCount(0);
    await expect(message(bia, "Mensagem apagada")).toHaveCount(2);
    await expect(message(bia, "respondendo")).toContainText("Mensagem apagada");
    await expect(message(bia, "Mensagem apagada").getByRole("button")).toHaveCount(0);

    await Promise.all([ana, bia].map((page) => page.context().close()));
  });

  test("o fluxo todo só pelo teclado, sem violação do axe", async ({ browser }) => {
    // O fluxo mais longo, com uma análise do axe a cada estado: no executor frio passa dos 30 s.
    test.slow();
    const name = unique("teclas");
    const [ana, bia] = await Promise.all([openSession(browser, account("tempo-a")), openSession(browser, account("tempo-b"))]);
    await ana.context().grantPermissions(["clipboard-read", "clipboard-write"]);

    // O canal é preparação do cenário; daqui em diante, só teclado.
    await createChannel(ana, name, "Público");
    const channel = bia.getByRole("link", { name, exact: true });
    await tabTo(bia, channel);
    await bia.keyboard.press("Enter");
    await expect(bia.getByRole("heading", { level: 1, name })).toBeVisible();

    // Menção: `@`, setas e Enter.
    await tabTo(ana, composer(ana));
    await ana.keyboard.type("olá @e2e-tempo-b");
    await expect(ana.getByRole("option", { name: new RegExp(displayName("tempo-b")) })).toHaveAttribute("aria-selected", "true");
    await expectNoViolations(ana, "lista de @ aberta");
    await ana.keyboard.press("Enter");
    await expect(composer(ana)).toHaveValue("olá @e2e-tempo-b ");
    await ana.keyboard.type("tudo bem?");
    await submitMessage(ana);
    const original = "olá @e2e-tempo-b tudo bem?";
    await expect(message(bia, original)).toBeVisible();
    await expect(composer(ana)).toHaveValue("");

    // Citar pelo menu: Shift+Tab sai do campo para as ações da última mensagem; o foco volta ao campo.
    await tabTo(bia, composer(bia));
    await tabTo(bia, message(bia, original).getByRole("button", { name: "Mais ações" }), { back: true });
    await bia.keyboard.press("Enter");
    await expect(bia.getByRole("menu")).toBeVisible();
    await expectNoViolations(bia, "menu de ações aberto", { portal: true });
    await chooseByArrows(bia, "Citar");
    await expect(composer(bia)).toBeFocused();
    await expect(bia.getByRole("group", { name: "Citação" })).toBeVisible();
    await expectNoViolations(bia, "campo citando");
    await bia.keyboard.type("tudo, e você?");
    await submitMessage(bia);
    await expect(composer(bia)).toHaveValue("");

    // Ir à original pela citação.
    const quote = message(ana, "tudo, e você?").getByRole("button", { name: /^Ir para a mensagem de/ });
    await expect(quote).toBeVisible();
    await tabTo(ana, quote, { back: true });
    await ana.keyboard.press("Enter");
    await expect(message(ana, original)).toBeFocused();

    // Copiar texto: da mensagem focada, Tab entra nas ações dela.
    await tabTo(ana, message(ana, original).getByRole("button", { name: "Mais ações" }));
    await ana.keyboard.press("Enter");
    await chooseByArrows(ana, "Copiar texto");
    await expect(ana.getByText("Texto copiado")).toBeVisible();
    expect(await ana.evaluate(() => navigator.clipboard.readText())).toBe(original);
    // O aviso segue o tema e a fonte do produto.
    await ana.emulateMedia({ colorScheme: "dark" });
    await expect
      .poll(() =>
        ana.locator("[data-sonner-toast]").evaluate((toast) => {
          const probe = document.body.appendChild(document.createElement("div"));
          probe.style.background = "var(--surface-raised)";
          const raised = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const style = getComputedStyle(toast);
          return { fundo: style.backgroundColor === raised, fonte: style.fontFamily === getComputedStyle(document.body).fontFamily };
        }),
      )
      .toEqual({ fundo: true, fonte: true });
    // O foco volta a "Mais ações", e a dica dele é montada no `body`, como o menu.
    await expectNoViolations(ana, "aviso de texto copiado, tema escuro", { portal: true });
    await ana.emulateMedia({ colorScheme: "light" });

    // Editar: Esc cancela e o foco fica na mensagem; Enter salva, e o foco também.
    const more = () => ana.locator('li[id^="mensagem-"]').first().getByRole("button", { name: "Mais ações" });
    const first = ana.locator('li[id^="mensagem-"]').first();
    await tabTo(ana, more(), { back: true });
    await ana.keyboard.press("Enter");
    await chooseByArrows(ana, "Editar");
    const editor = ana.getByRole("textbox", { name: "Editar mensagem" });
    await expect(editor).toBeFocused();
    await expectNoViolations(ana, "edição no lugar");
    await ana.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(first).toBeFocused();
    await tabTo(ana, more());
    await ana.keyboard.press("Enter");
    await chooseByArrows(ana, "Editar");
    await expect(editor).toBeFocused();
    await ana.keyboard.type(" (revisto)");
    await ana.keyboard.press("Enter");
    await expect(editor).toHaveCount(0);
    await expect(message(bia, "(revisto)")).toContainText("(editada)");
    await expect(first).toBeFocused();

    // Apagar: o diálogo abre em Cancelar; Esc devolve o foco às ações; confirmar deixa o foco na mensagem.
    await tabTo(ana, more());
    await ana.keyboard.press("Enter");
    await chooseByArrows(ana, "Apagar");
    const dialog = ana.getByRole("alertdialog");
    await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await expectNoViolations(ana, "diálogo de apagar");
    await ana.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(first).toBeFocused();
    await tabTo(ana, more());
    await ana.keyboard.press("Enter");
    await chooseByArrows(ana, "Apagar");
    await tabTo(ana, dialog.getByRole("button", { name: "Apagar" }));
    await ana.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(first).toContainText("Mensagem apagada");
    await expect(first).toBeFocused();
    await expect(message(bia, "Mensagem apagada")).toBeVisible();
    await expect(message(bia, "tudo, e você?")).toContainText("Mensagem apagada");

    await expect(ana.getByText("Texto copiado")).toHaveCount(0, { timeout: 15_000 });
    await expectNoViolations(ana, "conversa depois de apagar, de quem apagou");
    await expectNoViolations(bia, "conversa depois de apagar, de quem lê");

    await Promise.all([ana, bia].map((page) => page.context().close()));
  });
});
