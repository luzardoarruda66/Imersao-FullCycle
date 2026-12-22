import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Browser, type Locator, type Page } from "@playwright/test";

interface Account {
  email: string;
  password: string;
}

/** Contas criadas por `scripts/e2e.sh` com o comando `contas`, uma por cenário que muda estado. */
export function account(name: string): Account {
  const accounts = JSON.parse(process.env.E2E_ACCOUNTS ?? "{}") as Record<string, Account>;
  const found = accounts[name];
  if (!found) throw new Error(`Conta de teste "${name}" ausente em E2E_ACCOUNTS; rode scripts/e2e.sh`);
  return found;
}

// Cada teste chega à API com o próprio IP (`X-Forwarded-For`), para o teto por IP de tentativas de entrar não somar entre testes.
export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => {
    const octet = () => 1 + Math.floor(Math.random() * 250);
    await provide({ "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
  },
});

export { expect };

export async function signIn(page: Page, { email, password }: Account, from = "/entrar") {
  await page.goto(from);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  // Espera a Server Action gravar o cookie e redirecionar, antes de o teste seguir.
  await page.waitForURL((url) => !url.pathname.startsWith("/entrar"));
}

/**
 * Uma pessoa com a própria sessão e o próprio navegador (contexto), para os cenários com mais de uma pessoa ao mesmo
 * tempo. Cada contexto chega à API com o próprio IP, como no `test` acima.
 */
export async function openSession(browser: Browser, who: Account): Promise<Page> {
  const octet = () => 1 + Math.floor(Math.random() * 250);
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    extraHTTPHeaders: { "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` },
  });
  const page = await context.newPage();
  await signIn(page, who, "/entrar");
  return page;
}

/** O nome de uma conta de teste, como o comando `contas criar` o grava (`scripts/e2e.sh`). */
export const displayName = (name: string) => `E2E ${name}`;

/** Cria um canal pelo diálogo da lateral e espera a página do canal abrir. */
export async function createChannel(page: Page, name: string, kind: "Público" | "Privado") {
  await page.getByRole("button", { name: "Adicionar canal" }).click();
  await page.getByLabel("Nome").fill(name);
  await page.getByRole("radio", { name: new RegExp(`^${kind}`) }).click();
  await page.getByRole("button", { name: "Criar canal" }).click();
  await page.waitForURL(/\/conversas\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export async function openUserMenu(page: Page) {
  await page.getByRole("button", { name: /Menu do usuário/ }).click();
}

/**
 * Envia o que está no campo de mensagem com Enter. O campo esvazia antes de o envio anterior terminar, e um Enter
 * nesse intervalo é ignorado: espera o botão de enviar liberar, o sinal de que o formulário aceita o envio.
 */
export async function submitMessage(page: Page) {
  await expect(page.getByRole("button", { name: "Enviar mensagem" })).toBeEnabled();
  await page.getByRole("textbox", { name: /^Mensagem para/ }).press("Enter");
}

/** Um nome de canal por execução: o banco de desenvolvimento guarda os canais de uma rodada para a outra. */
export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;

export const composer = (page: Page) => page.getByRole("textbox", { name: /^Mensagem para/ });
/** A mensagem na lista, pelo texto do corpo dela (o trecho de uma citação não conta). */
export const message = (page: Page, text: string | RegExp) =>
  page.locator('li[id^="mensagem-"]').filter({ has: page.locator("p.text-body", { hasText: text }) });

/** Abre a conversa pela lateral e espera a página dela. */
export async function open(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(composer(page)).toBeVisible();
}

/** Anda com `Tab` (ou `Shift+Tab`) até o foco chegar no alvo: prova que ele é alcançável só pelo teclado. */
export async function tabTo(page: Page, target: Locator, { back = false } = {}) {
  await expect(target).toHaveCount(1);
  for (let i = 0; i < 600; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
  }
  throw new Error(`O foco não chegou no alvo por teclado: ${target.toString()}`);
}

export async function expectNoViolations(page: Page, state: string, { portal = false } = {}) {
  // Uma animação de entrada pela metade (opacidade parcial) falsearia o contraste; a cancelada no caminho não importa.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
  // O menu e a dica do Radix são montados no `body`, fora dos marcos da página, e a regra `region` (boa prática, não
  // critério do WCAG) os acusa; só nos estados com eles abertos ela fica de fora.
  const { violations } = await new AxeBuilder({ page }).disableRules(portal ? ["region"] : []).analyze();
  expect(violations, `axe: ${state}`).toEqual([]);
}

/** O diálogo "Agentes". Com ele aberto, o resto da página fica fora da árvore de acessibilidade. */
export const agentsDialog = (page: Page) => page.getByRole("dialog", { name: "Agentes" });

/** Abre o diálogo "Agentes" pela seção da lateral, com qualquer um dos quatro rótulos da ação. */
export async function openAgentsDialog(page: Page) {
  await page.getByRole("region", { name: "Agentes" }).getByRole("button").click();
  await expect(agentsDialog(page)).toBeVisible();
}

/** Deixa o agente desconectado, pelo diálogo, e o fecha. Só para quem administra. */
export async function ensureAgentDisconnected(page: Page, name: string) {
  await openAgentsDialog(page);
  const dialog = agentsDialog(page);
  const connect = dialog.getByRole("button", { name: `Conectar ${name}`, exact: true });
  const disconnect = dialog.getByRole("button", { name: `Desconectar ${name}`, exact: true });
  await expect(connect.or(disconnect)).toBeVisible();
  if (await disconnect.isVisible()) {
    await disconnect.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Desconectar" }).click();
    await expect(connect).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}
