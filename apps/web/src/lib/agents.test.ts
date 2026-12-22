import { applyAgentUpdate, disconnectedNoticeText, isAdmin, sidebarAction, type AgentList } from "./agents";

const agent = (id: string, conectado: boolean) => ({ id, nome: `Agente ${id}`, usuario: id, descricao: "Faz coisas.", conectado });
const ADMIN = { id: "p-luiz", nome: "Luiz Carlos", usuario: "luiz", cargo: "Tech Lead", presenca: "online" as const };
const list = (...agentes: ReturnType<typeof agent>[]): AgentList => ({ agentes, administradores: [ADMIN] });

describe("estado da ação da lateral", () => {
  it("o administrador vê connect sem nenhum conectado, add com parte e manage com todos", () => {
    expect(sidebarAction(list(agent("a", false), agent("b", false)), "p-luiz", true)).toBe("connect");
    expect(sidebarAction(list(agent("a", true), agent("b", false)), "p-luiz", true)).toBe("add");
    expect(sidebarAction(list(agent("a", true), agent("b", true)), "p-luiz", true)).toBe("manage");
  });

  it("sem agente no catálogo, o administrador vê connect", () => {
    expect(sidebarAction(list(), "p-luiz", true)).toBe("connect");
  });

  it("quem não está em administradores vê view, mesmo que a sessão diga que administra", () => {
    expect(sidebarAction(list(agent("a", false)), "p-bia", true)).toBe("view");
    expect(isAdmin(list(), "p-bia")).toBe(false);
    expect(isAdmin(list(), "p-luiz")).toBe(true);
  });

  it("sem a lista, o papel vem da sessão: manage para quem administra, view para os outros", () => {
    expect(sidebarAction(null, "p-luiz", true)).toBe("manage");
    expect(sidebarAction(null, "p-bia", false)).toBe("view");
  });
});

describe("aplica agente_atualizado", () => {
  it("troca o estado do agente e mantém os outros", () => {
    const before = list(agent("a", false), agent("b", true));
    const after = applyAgentUpdate(before, { id: "a", nome: "Agente a", usuario: "a", conectado: true });
    expect(after?.agentes.map((item) => [item.id, item.conectado])).toEqual([
      ["a", true],
      ["b", true],
    ]);
    expect(after?.administradores).toBe(before.administradores);
    expect(before.agentes[0]!.conectado).toBe(false);
  });

  it("o mesmo estado devolve a mesma lista", () => {
    const before = list(agent("a", true));
    expect(applyAgentUpdate(before, { id: "a", nome: "Agente a", usuario: "a", conectado: true })).toBe(before);
  });

  it("um agente que a lista não tem devolve null, para a lista ser relida", () => {
    expect(applyAgentUpdate(list(agent("a", true)), { id: "z", nome: "Novo", usuario: "novo", conectado: true })).toBeNull();
  });
});

describe("aviso de agente desconectado", () => {
  const ANA = { id: "p-ana", nome: "Ana Souza", usuario: "ana", cargo: null, presenca: "online" as const };
  const BETO = { id: "p-beto", nome: "Beto Reis", usuario: "beto", cargo: null, presenca: "online" as const };
  const withAdmins = (...administradores: AgentList["administradores"]): AgentList => ({ agentes: [], administradores });

  it("com administradores, pede a eles pelo nome, sem quem enviou", () => {
    expect(disconnectedNoticeText("Assistente", withAdmins(ADMIN), "p-bia")).toBe("O Assistente não está conectado. Peça a Luiz Carlos.");
    expect(disconnectedNoticeText("Assistente", withAdmins(ADMIN, ANA), "p-bia")).toBe(
      "O Assistente não está conectado. Peça a Luiz Carlos ou Ana Souza.",
    );
    expect(disconnectedNoticeText("Relatório", withAdmins(ADMIN, ANA, BETO), "p-ana")).toBe(
      "O Relatório não está conectado. Peça a Luiz Carlos ou Beto Reis.",
    );
    expect(disconnectedNoticeText("Relatório", withAdmins(ADMIN, ANA, BETO), "p-bia")).toBe(
      "O Relatório não está conectado. Peça a Luiz Carlos, Ana Souza ou Beto Reis.",
    );
  });

  it("sem administrador no workspace, fala na operação", () => {
    expect(disconnectedNoticeText("Assistente", withAdmins(), "p-bia")).toBe(
      "O Assistente não está conectado. Fale com quem opera a instalação para conectar um agente.",
    );
  });

  it("quem enviou é o único administrador, ou a lista não carregou: só a primeira frase", () => {
    expect(disconnectedNoticeText("Assistente", withAdmins(ADMIN), "p-luiz")).toBe("O Assistente não está conectado.");
    expect(disconnectedNoticeText("Assistente", null, "p-bia")).toBe("O Assistente não está conectado.");
  });
});
