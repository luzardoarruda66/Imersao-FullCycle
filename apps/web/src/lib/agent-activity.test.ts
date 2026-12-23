import { describe, expect, it } from "vitest";
import {
  AGENT_REQUEST_VALIDITY_MS,
  pruneResponding,
  replaceResponding,
  respondingText,
  startResponding,
  stopAgent,
  stopResponding,
  unconfirmResponding,
  NO_ACTIVITY,
} from "./agent-activity";

const assistente = { id: "b1", nome: "Assistente", usuario: "assistente" };
const relatorio = { id: "b2", nome: "Relatório", usuario: "relatorio" };
const agenda = { id: "b3", nome: "Agenda", usuario: "agenda" };
const item = (pedido_id: string, agente = assistente) => ({ pedido_id, agente });
const empty = NO_ACTIVITY;

describe("começa, para e expira por pedido", () => {
  it("o falso de um pedido não apaga o outro pedido do mesmo agente", () => {
    const both = startResponding(startResponding(empty, "c1", item("r1"), 0), "c1", item("r2"), 0);
    const one = stopResponding(both, "c1", "r1", 0);
    expect(respondingText(one, "c1")).toBe("Assistente está digitando…");
    expect(respondingText(stopResponding(one, "c1", "r2", 0), "c1")).toBeNull();
  });
  it("expira aos 2 minutos, e só o pedido que passou do prazo", () => {
    expect(AGENT_REQUEST_VALIDITY_MS).toBe(120_000);
    const state = startResponding(startResponding(empty, "c1", item("r1"), 1000), "c1", item("r2", relatorio), 2000);
    expect(pruneResponding(state, 120_999)).toBe(state);
    expect(respondingText(pruneResponding(state, 121_000), "c1")).toBe("Relatório está digitando…");
    expect(respondingText(pruneResponding(state, 122_000), "c1")).toBeNull();
  });
  it("o mesmo pedido entregue de novo não renova o prazo", () => {
    const state = startResponding(empty, "c1", item("r1"), 0);
    expect(startResponding(state, "c1", item("r1"), 60_000)).toBe(state);
  });
  it("parar um pedido que não está na conversa não mexe nos abertos", () => {
    const state = startResponding(empty, "c1", item("r1"), 0);
    expect(stopResponding(state, "c1", "r9", 0).open).toBe(state.open);
  });
  it("esquece os encerrados ao fim da validade, e a memória não cresce", () => {
    const stopped = stopResponding(startResponding(empty, "c1", item("r1"), 0), "c1", "r1", 1000);
    const state = stopResponding(stopped, "c1", "r9", 1000);
    expect(Object.keys(pruneResponding(state, 120_999).closed)).toEqual(["r1", "r9"]);
    expect(pruneResponding(state, 121_000)).toEqual(empty);
  });
});

describe("a mensagem do bot tira os pedidos do agente", () => {
  const state = [item("r1"), item("r2"), item("r3", relatorio)].reduce((s, i) => startResponding(s, "c1", i, 0), empty);
  it("todos os dele naquela conversa, e só os dele", () => {
    const other = startResponding(state, "c2", item("r4"), 0);
    const next = stopAgent(other, "c1", "b1", 0);
    expect(respondingText(next, "c1")).toBe("Relatório está digitando…");
    expect(respondingText(next, "c2")).toBe("Assistente está digitando…");
  });
  it("sem pedido do agente, devolve o mesmo estado", () => {
    expect(stopAgent(state, "c1", "b9", 0)).toBe(state);
    expect(stopAgent(state, "c9", "b1", 0)).toBe(state);
  });
});

describe("a leitura troca os pedidos da conversa", () => {
  it("um pedido encerrado não volta, nem pela leitura nem por um verdadeiro repetido", () => {
    const state = stopResponding(empty, "c1", "r1", 0);
    expect(respondingText(replaceResponding(state, "c1", [item("r1")], 0), "c1")).toBeNull();
    expect(startResponding(state, "c1", item("r1"), 0)).toBe(state);
    const answered = stopAgent(startResponding(empty, "c1", item("r2"), 0), "c1", "b1", 0);
    expect(respondingText(replaceResponding(answered, "c1", [item("r2")], 0), "c1")).toBeNull();
  });
  it("sem o pedido aberto por evento, a leitura só o tira se a conexão caiu depois dele", () => {
    const state = startResponding(empty, "c1", item("r1"), 0);
    expect(respondingText(replaceResponding(state, "c1", [], 0), "c1")).toBe("Assistente está digitando…");
    expect(respondingText(replaceResponding(unconfirmResponding(state), "c1", [], 0), "c1")).toBeNull();
  });
  it("tira o que a leitura não traz, põe o que ela traz e não mexe nas outras conversas", () => {
    const state = startResponding(replaceResponding(empty, "c1", [item("r1")], 0), "c2", item("r2"), 0);
    const next = replaceResponding(state, "c1", [item("r3", relatorio)], 0);
    expect(respondingText(next, "c1")).toBe("Relatório está digitando…");
    expect(respondingText(next, "c2")).toBe("Assistente está digitando…");
    expect(respondingText(replaceResponding(next, "c1", [], 0), "c1")).toBeNull();
  });
  it("o pedido que o cliente já conhecia mantém o prazo", () => {
    const state = startResponding(empty, "c1", item("r1"), 0);
    const next = replaceResponding(state, "c1", [item("r1")], 60_000);
    expect(respondingText(pruneResponding(next, 120_000), "c1")).toBeNull();
  });
  it("vazia sobre vazia devolve o mesmo estado", () => {
    expect(replaceResponding(empty, "c1", [], 0)).toBe(empty);
  });
});

describe("texto de um, dois e mais agentes", () => {
  const textOf = (...items: ReturnType<typeof item>[]) => respondingText(replaceResponding(empty, "c1", items, 0), "c1");
  it("nada sem pedido", () => expect(textOf()).toBeNull());
  it("um agente, mesmo com dois pedidos", () => {
    expect(textOf(item("r1"), item("r2"))).toBe("Assistente está digitando…");
  });
  it("dois agentes, na ordem dos pedidos", () => {
    expect(textOf(item("r1"), item("r2", relatorio))).toBe("Assistente e Relatório estão digitando…");
  });
  it("mais de dois", () => {
    expect(textOf(item("r1"), item("r2", relatorio), item("r3", agenda))).toBe("Há 3 agentes digitando…");
  });
});
