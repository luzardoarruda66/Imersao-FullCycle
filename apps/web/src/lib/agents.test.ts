import { applyAgentUpdate, isAdmin, sidebarAction, type AgentList } from "./agents";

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
