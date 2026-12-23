import { parseAgentText } from "@/lib/agent-text";

/**
 * Component `AgentText`: o texto do agente em blocos de cabeçalho, lista, tabela mono e parágrafo. **Nunca vira HTML**:
 * cada bloco é um elemento React com o texto puro dentro, que o React escapa, sem `dangerouslySetInnerHTML`.
 */
export function AgentText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-body break-words text-fg">
      {parseAgentText(text).map((block, index) => {
        switch (block.kind) {
          case "heading":
            return (
              <h3 key={index} className="text-body font-black">
                {block.text}
              </h3>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={index} className={block.ordered ? "list-decimal pl-6" : "list-disc pl-6"}>
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{item}</li>
                ))}
              </List>
            );
          }
          case "table":
            return (
              <div key={index} className="max-w-full overflow-x-auto">
                <table className="border-collapse font-mono text-small">
                  {block.header && (
                    <thead>
                      <tr>
                        {block.header.map((cell, cellIndex) => (
                          <th key={cellIndex} scope="col" className="border border-border px-2 py-1 text-left font-bold">
                            {cell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex} className="border border-border px-2 py-1">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "paragraph":
            return (
              <p key={index} className="whitespace-pre-wrap">
                {block.text}
              </p>
            );
        }
      })}
    </div>
  );
}
