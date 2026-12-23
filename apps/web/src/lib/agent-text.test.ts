import { parseAgentText } from "./agent-text";

describe("parseAgentText", () => {
  it("separa cabeçalho, lista, tabela e parágrafo", () => {
    const text = [
      "# Resumo de hoje",
      "O time fechou a demo.",
      "Faltam ajustes.",
      "",
      "- login",
      "* canal",
      "",
      "1. menção",
      "2. perfil",
      "",
      "| Quem | O quê |",
      "| --- | --- |",
      "| Ana | Histórico |",
      "",
      "Fim.",
    ].join("\n");
    expect(parseAgentText(text)).toEqual([
      { kind: "heading", text: "Resumo de hoje" },
      { kind: "paragraph", text: "O time fechou a demo.\nFaltam ajustes." },
      { kind: "list", ordered: false, items: ["login", "canal"] },
      { kind: "list", ordered: true, items: ["menção", "perfil"] },
      { kind: "table", header: ["Quem", "O quê"], rows: [["Ana", "Histórico"]] },
      { kind: "paragraph", text: "Fim." },
    ]);
  });

  it("tabela sem linha separadora não tem cabeçalho", () => {
    expect(parseAgentText("| a | b |\n| c | d |")).toEqual([{ kind: "table", header: null, rows: [["a", "b"], ["c", "d"]] }]);
  });

  it("texto comum é um parágrafo, e linhas vazias de sobra não viram blocos", () => {
    expect(parseAgentText("\n\nOlá, Ana.\n\n\n")).toEqual([{ kind: "paragraph", text: "Olá, Ana." }]);
    expect(parseAgentText("#sem espaço não é cabeçalho")).toEqual([{ kind: "paragraph", text: "#sem espaço não é cabeçalho" }]);
  });
});
