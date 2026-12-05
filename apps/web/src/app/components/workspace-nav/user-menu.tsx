"use client";

import { CircleUserRound, Lock, LogOut, Pencil } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setPresenceAction, signOutAction } from "@/app/actions/session";
import { BrowserNotificationsItem } from "@/app/components/activity/browser-notifications-item";
import { ChangePasswordDialog } from "@/app/components/auth/change-password-dialog";
import { EditProfileDialog } from "@/app/components/profile/edit-profile-dialog";
import { Avatar } from "@/app/components/ui/avatar";
import { PRESENCE_LABELS, PresenceAvatar, PresenceDot } from "@/app/components/ui/presence-dot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { useLiveProfile } from "@/lib/live-profiles";
import { profilePath, type PersonProfile } from "@/lib/people";
import { usePresence } from "@/lib/presence";

/** Menu do usuário, aberto pelo avatar (component set `UserMenu`): o nome e a presença, a marca de ausente, o Perfil e a edição dele, a senha, o aviso do navegador e sair. */
export function UserMenu({ profile: read, markedAway = false }: { profile: PersonProfile; markedAway?: boolean }) {
  // O que outra aba salvou vale aqui também: no avatar do trilho, no menu e no que o diálogo abre preenchido.
  const profile = useLiveProfile(read.id) ?? read;
  const name = profile.nome;
  const presence = usePresence(read.id, read.presenca);
  // Com a aba conectada, a própria pessoa só fica ausente pela marca: o que o tempo real disser vale sobre a leitura.
  const live = usePresence(read.id, undefined);
  const away = live ? live === "ausente" : markedAway;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <>
      {/* Não modal: o menu modal do Radix marca o resto da página com `aria-hidden`, com controles focáveis dentro (axe). */}
      <DropdownMenu modal={false}>
        {/* O nome vem do conteúdo (texto só para leitor de tela), e não de `aria-label`: com as iniciais visíveis no botão,
            o `aria-label` as deixaria fora do nome acessível (regra `label-content-name-mismatch` do axe). */}
        <DropdownMenuTrigger className="rounded-item transition-opacity duration-100 hover:opacity-80">
          <PresenceAvatar personId={read.id} name={name} presence={read.presenca} backdrop="chrome" />
          <span className="sr-only">Menu do usuário, {name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end" className="w-60">
          <DropdownMenuLabel className="flex items-center gap-3 py-1">
            <Avatar name={name} />
            <span className="flex min-w-0 flex-col">
              <span className="flex items-center gap-1">
                <span className="truncate text-body font-black text-fg">{name}</span>
                {/* Texto puro, sem `role="img"`: dentro do menu só podem entrar itens (regra `aria-required-children`). */}
                {profile.emoji && <span className="shrink-0">{profile.emoji}</span>}
              </span>
              {presence && (
                <span className="flex items-center gap-1 text-small text-fg-muted">
                  <PresenceDot presence={presence} decorative />
                  {PRESENCE_LABELS[presence]}
                </span>
              )}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              startTransition(async () => {
                const result = await setPresenceAction(!away);
                if (result?.error) toast.error(result.error);
              })
            }
          >
            <span>
              Definir como <strong className="font-bold">{away ? "disponível" : "ausente"}</strong>
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href={profilePath(profile.id)}>
              <CircleUserRound size={16} aria-hidden />
              Perfil
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil size={16} aria-hidden />
            Editar perfil
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialogOpen(true)}>
            <Lock size={16} aria-hidden />
            Trocar senha
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <BrowserNotificationsItem />
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() =>
              startTransition(async () => {
                const result = await signOutAction();
                if (result?.error) toast.error(result.error);
              })
            }>
            <LogOut size={16} aria-hidden />
            Sair do Full Cycle
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      <EditProfileDialog profile={profile} open={editing} onOpenChange={setEditing} />
    </>
  );
}
