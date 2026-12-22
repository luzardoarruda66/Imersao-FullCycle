"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { setAgentConnectionAction } from "@/app/actions/agents";
import { OpenDirectButton } from "@/app/components/person/open-direct-button";
import { Button } from "@/app/components/ui/button";
import { ConfirmDialog } from "@/app/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/app/components/ui/dialog";
import { EmptyState } from "@/app/components/ui/empty-state";
import { PresenceAvatar } from "@/app/components/ui/presence-dot";
import { Skeleton } from "@/app/components/ui/skeleton";
import { AGENTS_KEY, applyAgentUpdate, isAdmin, type Agent, type AgentAdmin, type AgentList } from "@/lib/agents";
import { profilePath } from "@/lib/people";
import { AgentRow } from "./agent-row";
import { fetchAgents, SessionEndedError } from "./agent-list";

const ADMIN_DESCRIPTION = "Conecte um agente ao workspace e mencione-o com @ em qualquer conversa.";
const MEMBER_DESCRIPTION = "Mencione um agente conectado com @ em qualquer conversa. Só administradores conectam ou desconectam agentes.";

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-item bg-surface-inset px-3 py-2 text-small text-fg">{children}</p>;
}

function AdminRow({ admin }: { admin: AgentAdmin }) {
  return (
    <li className="flex items-center gap-3 rounded-item p-2">
      <PresenceAvatar personId={admin.id} name={admin.nome} presence={admin.presenca} backdrop="raised" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Link href={profilePath(admin.id)} className="truncate text-body font-bold text-fg hover:underline">
          {admin.nome}
        </Link>
        <span className="truncate text-small text-fg-muted">
          @{admin.usuario}
          {admin.cargo ? ` · ${admin.cargo}` : ""}
        </span>
      </div>
      <OpenDirectButton personId={admin.id} size="sm" />
    </li>
  );
}

function Admins({ admins }: { admins: AgentAdmin[] }) {
  return (
    <section aria-labelledby="agentes-administradores" className="flex flex-col gap-1">
      <h3 id="agentes-administradores" className="text-small font-bold text-fg">
        Administradores
      </h3>
      <p className="text-small text-fg-muted">
        {admins.length > 0
          ? "Para conectar um agente, peça a um administrador."
          : "Ainda não há administrador no workspace. Fale com quem opera a instalação para conectar um agente."}
      </p>
      {admins.length > 0 && (
        <ul className="flex flex-col">
          {admins.map((admin) => (
            <AdminRow key={admin.id} admin={admin} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** O conteúdo do diálogo: montado só com ele aberto, relê a lista pelo BFF a cada abertura. */
function AgentsDialogContent({ memberId, sessionAdmin }: { memberId: string; sessionAdmin: boolean }) {
  const router = useRouter();
  const { data, error, mutate } = useSWR<AgentList | null>(AGENTS_KEY, fetchAgents, {
    revalidateOnMount: true,
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    onError: (failure) => {
      if (failure instanceof SessionEndedError) router.refresh();
    },
  });
  const [connecting, setConnecting] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Agent | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const list = data ?? null;
  const admin = list ? isAdmin(list, memberId) : sessionAdmin;

  /** Pede a mudança; no sucesso, grava o agente que voltou, sem esperar o evento. Sem papel ou sem o agente, relê a lista. */
  const change = async (agent: Agent, conectado: boolean) => {
    const result = await setAgentConnectionAction(agent.id, conectado);
    if (result.status === "ok") {
      await mutate((current) => (current ? (applyAgentUpdate(current, result.agente) ?? current) : current), { revalidate: false });
      return;
    }
    toast.error(result.message);
    if (result.code === "somente_administrador" || result.code === "agente_inexistente") void mutate();
  };

  const connect = async (agent: Agent) => {
    setConnecting(agent.id);
    try {
      await change(agent, true);
    } finally {
      setConnecting(null);
    }
  };

  const disconnect = async () => {
    if (!confirming) return;
    setDisconnecting(true);
    try {
      await change(confirming, false);
    } finally {
      setDisconnecting(false);
      setConfirming(null);
    }
  };

  let body: React.ReactNode;
  if (!list && error) {
    body = (
      <div role="alert">
        <EmptyState
          compact
          title="Não foi possível carregar os agentes"
          description="Verifique sua conexão e tente de novo."
          action={<Button onClick={() => void mutate()}>Tentar de novo</Button>}
        />
      </div>
    );
  } else if (!list) {
    body = (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Carregando agentes…</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-14 w-full rounded-item" />
        ))}
      </div>
    );
  } else if (list.agentes.length === 0) {
    body = <EmptyState compact title="Nenhum agente disponível" description="Quando o administrador publicar agentes, eles aparecem aqui para conectar." />;
  } else {
    const anyConnected = list.agentes.some((agent) => agent.conectado);
    body = (
      <>
        {!anyConnected && (
          <Notice>
            {admin
              ? "Nenhum agente conectado ainda. Conecte um para todo mundo poder mencioná-lo nas conversas."
              : "Nenhum agente conectado ainda. Peça a quem administra o workspace para conectar."}
          </Notice>
        )}
        <ul aria-label="Agentes" className="flex flex-col">
          {list.agentes.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              admin={admin}
              connecting={connecting === agent.id}
              busy={connecting !== null && connecting !== agent.id}
              onConnect={() => void connect(agent)}
              onDisconnect={() => setConfirming(agent)}
            />
          ))}
        </ul>
        {!admin && <Admins admins={list.administradores} />}
      </>
    );
  }

  return (
    <DialogContent title="Agentes" description={admin ? ADMIN_DESCRIPTION : MEMBER_DESCRIPTION}>
      <div className="flex flex-col gap-2 px-6 pt-3 pb-5">{body}</div>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => {
          if (!next && !disconnecting) setConfirming(null);
        }}
        title={`Desconectar ${confirming?.nome ?? ""}?`}
        description={`Ninguém mais vai conseguir mencionar @${confirming?.usuario ?? ""} nas conversas. As mensagens que ele já escreveu continuam lá, e você pode conectar de novo quando quiser. Os pedidos que ele estiver atendendo param na hora.`}
        confirmLabel="Desconectar"
        tone="destructive"
        pending={disconnecting}
        onConfirm={() => void disconnect()}
      />
    </DialogContent>
  );
}

/**
 * Diálogo "Agentes": a lista do catálogo com o estado de cada um. O administrador conecta e desconecta (com o
 * `ConfirmDialog` antes); quem não administra vê os estados e os administradores a quem pedir.
 */
export function AgentsDialog({
  open,
  onOpenChange,
  memberId,
  sessionAdmin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberId: string;
  /** O papel da sessão, usado só enquanto a lista não chega. */
  sessionAdmin: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <AgentsDialogContent memberId={memberId} sessionAdmin={sessionAdmin} />}
    </Dialog>
  );
}
