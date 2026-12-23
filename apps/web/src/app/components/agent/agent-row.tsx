import { Button } from "@/app/components/ui/button";
import type { Agent } from "@/lib/agents";
import { AgentAvatar } from "./agent-avatar";

/**
 * Linha de agente do diálogo (component `AgentRow`): avatar, nome, @usuário e descrição. O administrador vê Conectar
 * (ou Conectando) e Desconectar; os outros veem só o estado.
 */
export function AgentRow({
  agent,
  canManage,
  connecting = false,
  busy = false,
  onConnect,
  onDisconnect,
}: {
  agent: Agent;
  /** Quem administra vê Conectar e Desconectar; os outros, o estado. */
  canManage: boolean;
  connecting?: boolean;
  /** Outro pedido está em curso: os botões ficam travados. */
  busy?: boolean;
  onConnect?: () => void;
  onDisconnect?: () => void;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <AgentAvatar />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex min-w-0 gap-1 text-body">
          <span className="truncate font-bold text-fg">{agent.nome}</span>
          <span className="truncate text-fg-muted">@{agent.usuario}</span>
        </p>
        <p className="text-small text-fg-muted">{agent.descricao}</p>
      </div>
      {canManage ? (
        agent.conectado ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={onDisconnect} aria-label={`Desconectar ${agent.nome}`}>
            Desconectar
          </Button>
        ) : (
          <Button size="sm" loading={connecting} disabled={busy} onClick={onConnect} aria-label={`Conectar ${agent.nome}`}>
            Conectar
          </Button>
        )
      ) : (
        <span className="shrink-0 text-small text-fg-muted">{agent.conectado ? "Conectado" : "Não conectado"}</span>
      )}
    </li>
  );
}
