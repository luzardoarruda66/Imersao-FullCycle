"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrorsOf, updateProfileSchema, type FieldErrors } from "@/lib/schemas";
import { callChatApi, clearSessionCookie } from "@/server/chat-api";

type ProfileField = "nome" | "cargo" | "telefone" | "emoji" | "status";

export type UpdateProfileState =
  | { status: "idle" }
  | { status: "success" }
  | { status: "error"; fieldErrors?: FieldErrors<ProfileField>; general?: string };

const text = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

/** Salva o Perfil de quem tem a sessão: a rota não leva id, então não há como editar o de outra pessoa. */
export async function updateProfileAction(_previous: UpdateProfileState, formData: FormData): Promise<UpdateProfileState> {
  const parsed = updateProfileSchema.safeParse({
    nome: text(formData, "nome"),
    cargo: text(formData, "cargo"),
    telefone: text(formData, "telefone"),
    emoji: text(formData, "emoji"),
    status: text(formData, "status"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsOf<ProfileField>(parsed.error) };

  const result = await callChatApi("/v1/eu/perfil", { method: "PUT", body: parsed.data });
  if (result.kind === "ok") {
    // A casca (avatar e menu) e o Perfil aberto são relidos.
    revalidatePath("/", "layout");
    return { status: "success" };
  }
  if (result.kind === "invalid-session") {
    await clearSessionCookie();
    redirect("/entrar");
  }
  if (result.kind === "error" && result.code === "dados_invalidos") return { status: "error", general: "Dados inválidos." };
  return { status: "error", general: "Não foi possível salvar o perfil. Confira sua conexão e tente de novo." };
}
