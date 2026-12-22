import { AgentAvatar } from "@/app/components/agent/agent-avatar";
import { Avatar } from "@/app/components/ui/avatar";
import { Spinner } from "@/app/components/ui/spinner";
import { cn } from "@/app/utils/cn";
import { isAgentOption, type MentionOption } from "@/lib/mentions";

export const mentionOptionId = (listId: string, option: MentionOption) => `${listId}-${option.id}`;

/** O que vem depois do nome: o @usuário e, ao lado, a marca "Agente" ou o cargo da pessoa, quando ela tem. */
function detailOf(option: MentionOption): string {
  const tag = isAgentOption(option) ? "Agente" : option.cargo;
  return tag ? `@${option.usuario} · ${tag}` : `@${option.usuario}`;
}

/**
 * A lista de `@` sobre o campo de mensagem (`MentionOption`, frames "Lista de menções com Agente"): os participantes
 * da conversa e os agentes conectados, filtrados pelo que a pessoa digitou. O agente vem com o `AgentAvatar` e a marca
 * "Agente"; a pessoa, com o avatar de iniciais e o cargo. É um `listbox` ligado ao campo por `aria-activedescendant`; o foco nunca sai do campo. Sem resultado ou com
 * falha na busca, mostra o aviso no lugar das opções.
 */
export function MentionList({
  id,
  options,
  activeIndex,
  status,
  onChoose,
}: {
  id: string;
  options: MentionOption[];
  activeIndex: number;
  status: "loading" | "ready" | "error";
  onChoose: (option: MentionOption) => void;
}) {
  const notice =
    status === "error"
      ? "Não foi possível buscar as pessoas."
      : status === "ready" && options.length === 0
        ? "Nenhuma pessoa encontrada"
        : null;
  return (
    <div className="absolute inset-x-4 bottom-full z-20 mb-1 overflow-hidden rounded-card bg-surface-raised py-2 shadow-2">
      <ul id={id} role="listbox" aria-label="Pessoas para mencionar" className="flex max-h-64 flex-col overflow-y-auto">
        {options.map((option, index) => (
          <li
            key={option.id}
            id={mentionOptionId(id, option)}
            role="option"
            aria-selected={index === activeIndex}
            // O mouse não tira o foco do campo: o clique escolhe e o texto continua sendo digitado.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(option)}
            className={cn(
              "flex h-9 shrink-0 cursor-pointer items-center gap-2 px-4 text-body",
              index === activeIndex ? "bg-sidebar-active text-sidebar-on-active" : "text-fg hover:bg-surface-inset",
            )}
          >
            {isAgentOption(option) ? <AgentAvatar size="xs" /> : <Avatar name={option.nome} size="xs" />}
            <span className="shrink-0 font-bold">{option.nome}</span>
            <span className={cn("min-w-0 flex-1 truncate", index === activeIndex ? "text-sidebar-on-active" : "text-fg-muted")}>
              {detailOf(option)}
            </span>
          </li>
        ))}
      </ul>
      {status === "loading" && options.length === 0 && (
        <div role="status" aria-label="Buscando pessoas" className="flex justify-center py-2 text-fg-muted">
          <Spinner />
        </div>
      )}
      {notice && (
        <p role="status" className="px-3 py-2 text-small text-fg-muted">
          {notice}
        </p>
      )}
    </div>
  );
}
