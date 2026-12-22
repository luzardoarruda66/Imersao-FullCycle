import type { AgentList } from "./agents";
import { matchesTerm, activeMention, insertMention, mentionChoices, MENTION_LIST_LIMIT, splitMentions, type MentionOption } from "./mentions";

describe("activeMention", () => {
  it("acha o @ aberto logo antes do cursor, no começo do texto ou depois de espaço", () => {
    expect(activeMention("@", 1)).toEqual({ start: 0, end: 1, term: "" });
    expect(activeMention("Bom dia, @", 10)).toEqual({ start: 9, end: 10, term: "" });
    expect(activeMention("oi @bi", 6)).toEqual({ start: 3, end: 6, term: "bi" });
    expect(activeMention("linha\n@ana", 10)).toEqual({ start: 6, end: 10, term: "ana" });
  });

  it("usa só o que vem antes do cursor", () => {
    expect(activeMention("oi @bia tudo", 5)).toEqual({ start: 3, end: 5, term: "b" });
  });

  it("não abre em e-mail, depois de palavra, nem com espaço depois do @", () => {
    expect(activeMention("ana@empresa", 11)).toBeNull();
    expect(activeMention("oi @bia tudo", 12)).toBeNull();
    expect(activeMention("oi @ bia", 8)).toBeNull();
    expect(activeMention("sem arroba", 10)).toBeNull();
  });

  it("para no primeiro caractere que não é de @usuário", () => {
    expect(activeMention("oi @jo!", 7)).toBeNull();
    expect(activeMention("oi @jo.silva", 12)).toEqual({ start: 3, end: 12, term: "jo.silva" });
  });

  it("aceita maiúsculas na digitação e devolve o termo em minúsculas", () => {
    expect(activeMention("@Bia", 4)).toEqual({ start: 0, end: 4, term: "bia" });
  });
});

describe("insertMention", () => {
  it("troca o @ digitado pelo @usuário escolhido, com um espaço depois, e põe o cursor depois dele", () => {
    expect(insertMention("Bom dia, @bi", { start: 9, end: 12 }, "bia")).toEqual({ text: "Bom dia, @bia ", caret: 14 });
  });

  it("mantém o que vem depois do cursor", () => {
    expect(insertMention("oi @b e mais", { start: 3, end: 5 }, "bia")).toEqual({ text: "oi @bia  e mais", caret: 8 });
  });
});

describe("splitMentions", () => {
  const mencoes = [{ id: "p2", usuario: "bia" }];

  it("destaca só o @usuário que veio em menções", () => {
    expect(splitMentions("oi @bia, e @caio", mencoes)).toEqual([
      { text: "oi " },
      { mention: { id: "p2", usuario: "bia" }, text: "@bia" },
      { text: ", e @caio" },
    ]);
  });

  it("destaca cada ocorrência e ignora @ colado a palavra", () => {
    expect(splitMentions("@bia @bia ana@bia.com", mencoes)).toEqual([
      { mention: { id: "p2", usuario: "bia" }, text: "@bia" },
      { text: " " },
      { mention: { id: "p2", usuario: "bia" }, text: "@bia" },
      { text: " ana@bia.com" },
    ]);
  });

  it("não parte o @usuário mais longo que contém o menções (@biatriz)", () => {
    expect(splitMentions("oi @biatriz", mencoes)).toEqual([{ text: "oi @biatriz" }]);
  });

  it("sem menções devolve o texto inteiro", () => {
    expect(splitMentions("oi @bia", [])).toEqual([{ text: "oi @bia" }]);
    expect(splitMentions("", mencoes)).toEqual([]);
  });

  it("reconhece o @usuário seguido de pontuação", () => {
    expect(splitMentions("valeu @bia.", mencoes)).toEqual([
      { text: "valeu " },
      { mention: { id: "p2", usuario: "bia" }, text: "@bia" },
      { text: "." },
    ]);
  });
});

describe("matchesTerm", () => {
  const joao = { nome: "João Lima", usuario: "jlima" };

  it("acha por parte do @usuário ou do nome, sem diferenciar maiúsculas e acentos", () => {
    expect(matchesTerm(joao, "")).toBe(true);
    expect(matchesTerm(joao, "lim")).toBe(true);
    expect(matchesTerm(joao, "joao")).toBe(true);
    expect(matchesTerm(joao, "caio")).toBe(false);
  });
});

describe("mentionChoices", () => {
  const person = (id: string, nome: string, usuario: string): MentionOption => ({ id, nome, usuario, tipo: "pessoa", cargo: null });
  const agentOption = (id: string, nome: string, usuario: string): MentionOption => ({ id, nome, usuario, tipo: "agente", cargo: null });
  const agent = (id: string, nome: string, usuario: string, conectado: boolean) => ({ id, nome, usuario, descricao: "Faz coisas.", conectado });
  const BIA = person("p-bia", "Bia Souza", "bia");
  const ZE = person("p-ze", "Zé Lima", "ze");
  const ASSISTENTE = agentOption("b-assistente", "Assistente", "assistente");

  it("mentionChoices tira o agente desconectado e põe o conectado que casa com a busca", () => {
    const list: AgentList = {
      agentes: [agent("b-assistente", "Assistente", "assistente", false), agent("b-vendas", "Vendas", "vendas", true), agent("b-relatorio", "Relatório", "relatorio", true)],
      administradores: [],
    };
    expect(mentionChoices([ASSISTENTE, BIA, ZE], list, "")).toEqual([BIA, agentOption("b-relatorio", "Relatório", "relatorio"), agentOption("b-vendas", "Vendas", "vendas"), ZE]);
    expect(mentionChoices([BIA], list, "ven")).toEqual([BIA, agentOption("b-vendas", "Vendas", "vendas")]);
  });

  it("não repete o agente que a resposta já trouxe", () => {
    const list: AgentList = { agentes: [agent("b-assistente", "Assistente", "assistente", true)], administradores: [] };
    expect(mentionChoices([ASSISTENTE, BIA], list, "")).toEqual([ASSISTENTE, BIA]);
  });

  it("agentes e pessoas contam juntos no limite da lista, na ordem por nome", () => {
    const people = Array.from({ length: MENTION_LIST_LIMIT }, (_, index) => person(`p-${index}`, `Pessoa ${String(index).padStart(2, "0")}`, `p${index}`));
    const list: AgentList = { agentes: [agent("b-assistente", "Assistente", "assistente", true), agent("b-zeta", "Zeta", "zeta", true)], administradores: [] };
    const choices = mentionChoices(people, list, "");
    expect(choices).toHaveLength(MENTION_LIST_LIMIT);
    expect(choices[0]).toEqual(ASSISTENTE);
    expect(choices.slice(1)).toEqual(people.slice(0, MENTION_LIST_LIMIT - 1));
    expect(choices.some((option) => option.id === "b-zeta")).toBe(false);
  });

  it("sem a lista de agentes, vale a resposta como veio", () => {
    expect(mentionChoices([ASSISTENTE, BIA], null, "")).toEqual([ASSISTENTE, BIA]);
    expect(mentionChoices([ASSISTENTE, BIA], undefined, "")).toEqual([ASSISTENTE, BIA]);
  });
});
