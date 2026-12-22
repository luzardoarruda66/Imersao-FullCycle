import { z } from "zod";
import { DEFAULT_TIME_ZONE, isTimeZone } from "./agents";
import { STATUS_EMOJIS } from "./people";

const EMAIL_MESSAGE = "Informe um e-mail válido, como nome@empresa.com.";

/** Entrada das Server Actions, validada antes de chamar a API do chat (ADR 0024). */
export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, EMAIL_MESSAGE)
    .pipe(z.email(EMAIL_MESSAGE)),
  senha: z.string().min(1, "Informe sua senha."),
});

export const changePasswordSchema = z
  .object({
    senhaAtual: z.string().min(1, "Informe a senha atual."),
    novaSenha: z.string().min(1, "Informe a nova senha."),
    confirmacao: z.string().min(1, "Confirme a nova senha."),
  })
  .refine((value) => !value.novaSenha || !value.confirmacao || value.novaSenha === value.confirmacao, {
    path: ["confirmacao"],
    message: "As senhas não são iguais.",
  });

/** Limites das conversas (LLD, seção 9, "Valores e configuração"). */
export const CHANNEL_NAME_MAX = 80;
export const MESSAGE_TEXT_MAX = 4000;
export const MESSAGE_OVER_LIMIT = "A mensagem passa de 4.000 caracteres. Divida o texto em mais de uma mensagem.";

export const createChannelSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(1, `Informe um nome de 1 a ${CHANNEL_NAME_MAX} caracteres.`)
    .max(CHANNEL_NAME_MAX, `O nome pode ter no máximo ${CHANNEL_NAME_MAX} caracteres.`),
  // Sem tipo escolhido de antemão: quem não escolhe vê o erro, e nenhum canal sai público por engano.
  tipo: z.enum(["publico", "privado"], { error: "Escolha se o canal é público ou privado." }),
});

export const PERSON_NAME_MAX = 80;
export const JOB_TITLE_MAX = 80;
export const PHONE_MAX = 30;
export const STATUS_TEXT_MAX = 100;

const optionalText = (label: string, max: number) => z.string().trim().max(max, `${label} pode ter no máximo ${max} caracteres.`);

/** O Perfil que o próprio membro edita: aparado, e o opcional vazio apaga o que havia. */
export const updateProfileSchema = z.object({
  nome: z.string().trim().min(1, "Informe seu nome completo.").max(PERSON_NAME_MAX, `O nome pode ter no máximo ${PERSON_NAME_MAX} caracteres.`),
  cargo: optionalText("O cargo", JOB_TITLE_MAX),
  telefone: optionalText("O telefone", PHONE_MAX),
  emoji: z.enum(["", ...STATUS_EMOJIS.map((item) => item.emoji)]),
  status: optionalText("A mensagem de status", STATUS_TEXT_MAX),
});

export const sendMessageSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(1, "Escreva uma mensagem.")
    .max(MESSAGE_TEXT_MAX, MESSAGE_OVER_LIMIT),
  /** A mensagem que esta cita; ausente ou vazia é uma mensagem sem citação. */
  citacaoId: z.preprocess((value) => (value === "" ? undefined : value), z.uuid().optional()),
  /** Identificador de envio, gerado pelo campo: o mesmo a cada nova tentativa da mesma mensagem. */
  envioId: z.preprocess((value) => (value === "" ? undefined : value), z.uuid().optional()),
  /** O fuso do navegador, que vai aos pedidos ao agente; ausente ou inválido vira o fuso do produto. */
  fuso: z.preprocess((value) => (typeof value === "string" && isTimeZone(value) ? value : DEFAULT_TIME_ZONE), z.string()),
});

/** O texto novo de uma mensagem editada: as mesmas regras do envio. */
export const editMessageSchema = z.object({
  texto: z.string().trim().min(1, "Escreva uma mensagem.").max(MESSAGE_TEXT_MAX, MESSAGE_OVER_LIMIT),
});

export const inviteSchema = z.object({
  membrosIds: z.array(z.uuid()).min(1, "Escolha pelo menos uma pessoa."),
});

export const openDirectSchema = z.object({ membroId: z.uuid() });

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

/** Primeiro erro de cada campo, para mostrar na tela. */
export function fieldErrorsOf<K extends string>(error: z.ZodError): FieldErrors<K> {
  const result: FieldErrors<K> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]) as K;
    result[key] ??= issue.message;
  }
  return result;
}
