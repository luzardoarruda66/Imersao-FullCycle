/**
 * Os blocos do texto de um agente (component `AgentText`): cabeçalho, lista, tabela mono e parágrafo. É uma leitura
 * linha a linha, sem markdown completo: o resto do texto continua texto, e o componente o desenha como dados, nunca HTML.
 */
export type AgentBlock =
  | { kind: "heading"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; header: string[] | null; rows: string[][] }
  | { kind: "paragraph"; text: string };

const HEADING = /^#{1,6}\s+(.*)$/;
const UNORDERED = /^[-*]\s+(.*)$/;
const ORDERED = /^\d+\.\s+(.*)$/;
const TABLE_SEPARATOR = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/;

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

export function parseAgentText(text: string): AgentBlock[] {
  const blocks: AgentBlock[] = [];
  const last = () => blocks[blocks.length - 1];
  // A linha vazia encerra o bloco aberto: o próximo começa outro, mesmo que seja do mesmo tipo.
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      open = false;
      continue;
    }
    const current = open ? last() : undefined;
    const heading = HEADING.exec(line);
    const unordered = UNORDERED.exec(line);
    const ordered = ORDERED.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", text: heading[1]!.trim() });
      open = false;
      continue;
    }
    if (unordered || ordered) {
      const isOrdered = !unordered;
      const item = (unordered ?? ordered)![1]!.trim();
      if (current?.kind === "list" && current.ordered === isOrdered) current.items.push(item);
      else blocks.push({ kind: "list", ordered: isOrdered, items: [item] });
    } else if (line.trimStart().startsWith("|")) {
      if (current?.kind === "table") {
        // A separadora logo depois da primeira linha faz dela o cabeçalho.
        if (TABLE_SEPARATOR.test(line.trim())) {
          if (current.header === null && current.rows.length === 1) current.header = current.rows.pop()!;
        } else current.rows.push(cellsOf(line));
      } else blocks.push({ kind: "table", header: null, rows: [cellsOf(line)] });
    } else if (current?.kind === "paragraph") current.text = `${current.text}\n${line}`;
    else blocks.push({ kind: "paragraph", text: line });
    open = true;
  }
  return blocks;
}
