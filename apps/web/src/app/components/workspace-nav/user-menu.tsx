"use client";

import { CircleUserRound, Lock, LogOut, Pencil } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { signOutAction } from "@/app/actions/session";
import { ChangePasswordDialog } from "@/app/components/auth/change-password-dialog";
import { EditProfileDialog } from "@/app/components/profile/edit-profile-dialog";
import { Avatar } from "@/app/components/ui/avatar";
import { PresenceAvatar } from "@/app/components/ui/presence-dot";
import { StatusEmoji } from "@/app/components/ui/status-emoji";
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

/** Menu do usuário, aberto pelo avatar (component set `UserMenu`): o nome, o Perfil e a edição dele, a senha e sair. */
export function UserMenu({ profile: read }: { profile: PersonProfile }) {
  // O que outra aba salvou vale aqui também: no avatar do trilho, no menu e no que o diálogo abre preenchido.
  const profile = useLiveProfile(read.id) ?? read;
  const name = profile.nome;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <>
      <DropdownMenu>
        {/* O nome vem do conteúdo (texto só para leitor de tela), e não de `aria-label`: com as iniciais visíveis no botão,
            o `aria-label` as deixaria fora do nome acessível (regra `label-content-name-mismatch` do axe). */}
        <DropdownMenuTrigger className="rounded-item transition-opacity duration-100 hover:opacity-80">
          <PresenceAvatar personId={read.id} name={name} presence={read.presenca} backdrop="chrome" />
          <span className="sr-only">Menu do usuário, {name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end" className="w-60">
          <DropdownMenuLabel className="flex items-center gap-3 py-1">
            <Avatar name={name} />
            <span className="text-body font-black text-fg">{name}</span>
            <StatusEmoji emoji={profile.emoji} />
          </DropdownMenuLabel>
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
