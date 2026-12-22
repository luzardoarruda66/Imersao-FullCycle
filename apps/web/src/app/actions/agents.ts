"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { Agent } from "@/lib/agents";
import { clearSessionCookie } from "@/server/chat-api";
import { setAgentConnection } from "@/server/agents";

/** Os códigos que a tela trata: sem papel e sem o agente, ela relê a lista; os outros só mostram a falha. */
export type AgentConnectionErrorCode = "dados_invalidos" | "somente_administrador" | "agente_inexistente" | "indisponivel" | "falhou";

export type SetAgentConnectionResult =
  | { status: "ok"; agente: Agent }
  | { status: "error"; code: AgentConnectionErrorCode; message: string };

const inputSchema = z.object({ agentId: z.string().trim().min(1).max(100), conectado: z.boolean() });

const API_CODES: readonly string[] = ["dados_invalidos", "somente_administrador", "agente_inexistente"] satisfies AgentConnectionErrorCode[];
const isApiCode = (code: string): code is AgentConnectionErrorCode => API_CODES.includes(code);

const failed = (conectado: boolean) => (conectado ? "Não foi possível conectar o agente" : "Não foi possível desconectar o agente");

function messageOf(code: AgentConnectionErrorCode, conectado: boolean): string {
  if (code === "somente_administrador") return conectado ? "Só administradores conectam agentes" : "Só administradores desconectam agentes";
  if (code === "agente_inexistente") return "Este agente não está mais no catálogo";
  return failed(conectado);
}

/**
 * Conecta ou desconecta um agente (Server Action, ADR 0024): o botão Conectar e a confirmação do Desconectar chamam a
 * mesma. A API confere o papel a cada pedido; esconder o botão de quem não administra não protege nada. Sem
 * `revalidatePath`: a lateral vive no SWR, e a resposta mais o `agente_atualizado` bastam.
 */
export async function setAgentConnectionAction(agentId: string, conectado: boolean): Promise<SetAgentConnectionResult> {
  const parsed = inputSchema.safeParse({ agentId, conectado });
  if (!parsed.success) return { status: "error", code: "dados_invalidos", message: failed(conectado) };

  const result = await setAgentConnection(parsed.data.agentId, parsed.data.conectado);
  if (result.kind === "ok") return { status: "ok", agente: result.data };
  if (result.kind === "invalid-session") {
    await clearSessionCookie();
    redirect("/entrar");
  }
  const code: AgentConnectionErrorCode = result.kind === "unavailable" ? "indisponivel" : isApiCode(result.code) ? result.code : "falhou";
  return { status: "error", code, message: messageOf(code, parsed.data.conectado) };
}
