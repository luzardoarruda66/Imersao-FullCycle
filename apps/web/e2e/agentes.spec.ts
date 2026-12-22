import type { Page } from "@playwright/test";
import {
  account,
  agentsDialog,
  composer,
  createChannel,
  displayName,
  ensureAgentDisconnected,
  expect,
  expectNoViolations,
  message,
  open,
  openAgentsDialog,
  openSession,
  submitMessage,
  tabTo,
  test,
  unique,
} from "./fixtures";

// O `agents` roda com o modelo falso (`scripts/e2e.sh`). Estes três valores são os do `EchoLlm`, em
// `apps/agents/src/agents_service/models.py`: o que ele responde, a marca que o faz demorar e quanto.
const ECHO_REPLY = "Olá! Sou o Assistente, em modo de teste.";
const SLOW = "#lento";
const SLOW_MS = 6_000;
const DISCONNECTED_REPLY = "O Assistente foi desconectado e não vai responder a este pedido.";

/** O pedido passa pela API do chat, pelo BFF e pelo `agents`; no primeiro, o servidor de desenvolvimento ainda compila as rotas. */
const ROUND_TRIP = { timeout: 15_000 };

const agentsSection = (page: Page) => page.getByRole("region", { name: "Agentes" });
const agentInSidebar = (page: Page) => agentsSection(page).getByText("Assistente", { exact: true });
const agentOption = (page: Page) => page.getByRole("option", { name: /^Assistente/ });
/** A mensagem do bot com este texto, citando o pedido. */
const botReply = (page: Page, text: string, request: string) =>
  page
    .locator('li[id^="mensagem-"]')
    .filter({ hasText: text })
    .filter({ has: page.getByRole("button", { name: new RegExp(`^Ir para a mensagem de ${displayName("agentes-membro")}`) }).filter({ hasText: request }) });
/** O indicador, na região viva. Por CSS, e não pelo papel: com um diálogo aberto, a conversa sai da árvore de acessibilidade. */
const responding = (page: Page) =>
  page.locator('[role="status"][aria-live="polite"]').filter({ hasText: "Assistente está digitando…" });
const disconnectedNotice = (page: Page) => page.getByRole("status").filter({ hasText: "O Assistente não está conectado." });

/** Escreve "@assistente " escolhendo o agente na lista de `@`, e então o pedido, e envia. */
async function ask(page: Page, request: string) {
  await composer(page).pressSequentially("@assis");
  await expect(agentOption(page)).toHaveAttribute("aria-selected", "true", ROUND_TRIP);
  await page.keyboard.press("Enter");
  await page.keyboard.type(request);
  await submitMessage(page);
}

async function connect(page: Page) {
  await openAgentsDialog(page);
  await agentsDialog(page).getByRole("button", { name: "Conectar Assistente", exact: true }).click();
  await expect(agentsDialog(page).getByRole("button", { name: "Desconectar Assistente" })).toBeVisible(ROUND_TRIP);
}

async function closeAgentsDialog(page: Page) {
  await page.keyboard.press("Escape");
  await expect(agentsDialog(page)).toHaveCount(0);
}

/** O axe no estado que está na tela, nos temas claro e escuro. */
async function expectAccessible(page: Page, state: string, options?: { portal: boolean }) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expectNoViolations(page, `${state}, tema ${colorScheme}`, options);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

// Em série, com as mesmas duas páginas: cada caso parte do estado do anterior, e nenhum recarrega.
test.describe.configure({ mode: "serial" });

test.describe("Agentes", () => {
  let admin: Page;
  let member: Page;

  test.beforeAll(async ({ browser }) => {
    // É o primeiro arquivo da suíte: as páginas compilam aqui.
    test.setTimeout(120_000);
    admin = await openSession(browser, account("agentes-admin"));
    // O estado do bot fica no banco de uma execução para a outra.
    await ensureAgentDisconnected(admin, "Assistente");
    const channel = unique("agentes");
    await createChannel(admin, channel, "Público");
    member = await openSession(browser, account("agentes-membro"));
    await open(member, channel);
  });

  test.afterAll(async ({ browser }) => {
    // Uma sessão nova: se um caso falhou, as páginas podem ter ficado com um diálogo aberto. As outras suítes contam com
    // o agente desconectado.
    const page = await openSession(browser, account("agentes-admin"));
    await ensureAgentDisconnected(page, "Assistente");
    await Promise.all([page, admin, member].map((each) => each?.context().close()));
  });

  test("o administrador conecta pelo teclado e o outro membro vê o agente sem recarregar", async () => {
    await expect(agentInSidebar(member)).toHaveCount(0);

    await tabTo(admin, agentsSection(admin).getByRole("button", { name: /^Conectar agentes/ }));
    await admin.keyboard.press("Enter");
    await expect(agentsDialog(admin)).toBeVisible();
    await tabTo(admin, agentsDialog(admin).getByRole("button", { name: "Conectar Assistente", exact: true }));
    await admin.keyboard.press("Enter");
    await expect(agentsDialog(admin).getByRole("button", { name: "Desconectar Assistente" })).toBeVisible(ROUND_TRIP);
    await closeAgentsDialog(admin);

    await expect(agentInSidebar(member)).toBeVisible();
    await composer(member).pressSequentially("@assis");
    await expect(agentOption(member)).toBeVisible(ROUND_TRIP);
    await expect(agentOption(member)).toContainText("Agente");
    await composer(member).fill("");
  });

  test("o membro escolhe o agente na lista de @ e recebe a resposta na conversa", async () => {
    await tabTo(member, composer(member));
    // "a" casa também com as pessoas das contas de teste: as setas têm por onde andar.
    await member.keyboard.type("@a");
    await expect(agentOption(member)).toBeVisible(ROUND_TRIP);
    await expect(member.getByRole("option").nth(1)).toBeVisible();
    const selected = member.getByRole("option", { selected: true });
    // Sai da primeira opção e volta com a outra seta, ou anda até o agente se ele não for a primeira.
    await member.keyboard.press("ArrowDown");
    await expect(member.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await member.keyboard.press("ArrowUp");
    await expect(member.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    const position = (await member.getByRole("option").allTextContents()).findIndex((text) => text.startsWith("Assistente"));
    for (let i = 0; i < position; i++) await member.keyboard.press("ArrowDown");
    await expect(selected).toHaveText(/^Assistente/);
    await member.keyboard.press("Enter");
    await expect(composer(member)).toHaveValue("@assistente ");
    const request = "o que você faz?";
    await member.keyboard.type(request);
    await submitMessage(member);

    for (const page of [member, admin]) {
      const reply = botReply(page, ECHO_REPLY, request);
      await expect(reply).toBeVisible(ROUND_TRIP);
      await expect(reply.getByText("Agente", { exact: true })).toBeVisible();
      await expect(responding(page)).toHaveCount(0);
    }
  });

  test("desconectar durante o pedido avisa na conversa e nenhuma resposta chega depois", async () => {
    test.slow();
    // O administrador deixa a confirmação pronta, só pelo teclado: o eco lento dura poucos segundos, e o caminho até o
    // botão não pode gastá-los.
    await tabTo(admin, agentsSection(admin).getByRole("button", { name: "Gerenciar agentes" }));
    await admin.keyboard.press("Enter");
    await tabTo(admin, agentsDialog(admin).getByRole("button", { name: "Desconectar Assistente" }));
    await admin.keyboard.press("Enter");
    const confirmation = admin.getByRole("alertdialog", { name: "Desconectar Assistente?" });
    await expect(confirmation.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await tabTo(admin, confirmation.getByRole("button", { name: "Desconectar" }));

    const request = `${SLOW} vai ser interrompido`;
    await ask(member, request);
    await expect(responding(member)).toBeVisible(ROUND_TRIP);
    await expect(responding(admin)).toBeVisible();
    await admin.keyboard.press("Enter");
    await expect(confirmation).toHaveCount(0);
    await closeAgentsDialog(admin);

    for (const page of [member, admin]) {
      await expect(botReply(page, DISCONNECTED_REPLY, request)).toBeVisible();
      await expect(responding(page)).toHaveCount(0);
    }
    await expect(agentInSidebar(member)).toHaveCount(0);

    // Provar que nada chega pede esperar o tempo todo do eco lento, com folga para a gravação.
    await member.waitForTimeout(SLOW_MS + 2_000);
    for (const page of [member, admin]) await expect(botReply(page, ECHO_REPLY, request)).toHaveCount(0);
  });

  test("o @ de um agente desconectado vai como texto e só quem enviou vê o aviso", async () => {
    const text = "@assistente você está aí?";
    await composer(member).pressSequentially(text);
    await submitMessage(member);

    const sent = message(member, text);
    await expect(sent).toBeVisible();
    // Outro administrador do banco local também entra na frase: vale conter o nome deste.
    await expect(sent.getByRole("status")).toContainText("O Assistente não está conectado. Peça a");
    await expect(sent.getByRole("status")).toContainText(displayName("agentes-admin"));
    // Texto comum: o "@assistente" não fica num trecho próprio, como ficaria o de uma menção.
    await expect(sent.getByText("@assistente", { exact: true })).toHaveCount(0);

    await expect(message(admin, text)).toBeVisible();
    await expect(disconnectedNotice(admin)).toHaveCount(0);
  });

  test("axe sem violação nos estados dos agentes, nos dois temas", async () => {
    // Uma análise por estado e por tema, e dois pedidos lentos.
    test.setTimeout(180_000);

    // A conversa traz dos casos anteriores a resposta do bot, o aviso de desconexão no meio do pedido e o do H6.
    await expect(member.getByText(ECHO_REPLY, { exact: true })).toBeInViewport();
    await expect(member.getByText(DISCONNECTED_REPLY, { exact: true })).toBeInViewport();
    await expect(disconnectedNotice(member)).toBeInViewport();
    await expectAccessible(member, "conversa com as mensagens do bot e o aviso de agente desconectado");
    await expectAccessible(admin, "lateral sem agente conectado, de quem administra");

    await openAgentsDialog(member);
    await expect(agentsDialog(member).getByText("Não conectado", { exact: true })).toBeVisible();
    await expectAccessible(member, "diálogo Agentes sem conectados, de quem não administra", { portal: true });
    await closeAgentsDialog(member);
    await openAgentsDialog(admin);
    await expectAccessible(admin, "diálogo Agentes sem conectados, de quem administra", { portal: true });
    await closeAgentsDialog(admin);

    await connect(admin);
    await expectAccessible(admin, "diálogo Agentes com conectado, de quem administra", { portal: true });
    await agentsDialog(admin).getByRole("button", { name: "Desconectar Assistente" }).click();
    const confirmation = admin.getByRole("alertdialog");
    await expect(confirmation).toBeVisible();
    await expectAccessible(admin, "diálogo Desconectar agente", { portal: true });
    await confirmation.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirmation).toHaveCount(0);
    await closeAgentsDialog(admin);
    await expect(agentInSidebar(admin)).toBeVisible();
    await expectAccessible(admin, "lateral com o agente, de quem administra");

    await expect(agentInSidebar(member)).toBeVisible();
    await openAgentsDialog(member);
    await expect(agentsDialog(member).getByText("Conectado", { exact: true })).toBeVisible();
    await expectAccessible(member, "diálogo Agentes com conectado, de quem não administra", { portal: true });
    await closeAgentsDialog(member);

    await composer(member).pressSequentially("@assis");
    await expect(agentOption(member)).toBeVisible();
    await expectAccessible(member, "lista de @ com o agente");
    await composer(member).fill("");

    // Um pedido lento por tema: as duas análises podem não caber no tempo de um só.
    for (const colorScheme of ["light", "dark"] as const) {
      const request = `${SLOW} no tema ${colorScheme}`;
      await member.emulateMedia({ colorScheme });
      await ask(member, request);
      await expect(responding(member)).toBeVisible(ROUND_TRIP);
      await expectNoViolations(member, `agente respondendo, tema ${colorScheme}`);
      // O indicador ainda está na tela: a análise foi mesmo deste estado.
      await expect(responding(member)).toBeVisible();
      await expect(botReply(member, ECHO_REPLY, request)).toBeVisible(ROUND_TRIP);
    }
  });
});
