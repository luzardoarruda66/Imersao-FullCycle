"use client";

import { ToggleGroup } from "radix-ui";
import { useActionState, useState } from "react";
import { toast } from "sonner";
import { updateProfileAction, type UpdateProfileState } from "@/app/actions/profile";
import { Button } from "@/app/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/app/components/ui/dialog";
import { Field, Input } from "@/app/components/ui/field";
import { STATUS_EMOJIS, type PersonProfile } from "@/lib/people";

const IDLE: UpdateProfileState = { status: "idle" };

function EditProfileForm({ profile, onDone }: { profile: PersonProfile; onDone: () => void }) {
  // O aviso e o fechamento saem junto da resposta: num efeito, a releitura da casca os repetiria.
  const [state, formAction, pending] = useActionState(async (previous: UpdateProfileState, formData: FormData) => {
    const result = await updateProfileAction(previous, formData);
    if (result.status === "success") {
      toast.success("Perfil atualizado");
      onDone();
    }
    return result;
  }, IDLE);
  // Controlados: o React 19 limpa os campos não controlados depois do envio, e quem erra um campo não deve redigitar os outros.
  const [values, setValues] = useState({
    nome: profile.nome,
    cargo: profile.cargo ?? "",
    telefone: profile.telefone ?? "",
    emoji: profile.emoji ?? "",
    status: profile.status ?? "",
  });
  const bind = (key: keyof typeof values) => ({
    name: key,
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValues((current) => ({ ...current, [key]: event.target.value })),
  });
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <form action={formAction} noValidate>
      <div className="flex flex-col gap-4 px-6 py-3">
        <Field id="nome" label="Nome completo" error={errors?.nome}>
          {(aria) => <Input {...aria} {...bind("nome")} autoComplete="name" data-autofocus />}
        </Field>
        <Field id="cargo" label="Cargo" optional error={errors?.cargo}>
          {(aria) => <Input {...aria} {...bind("cargo")} autoComplete="organization-title" />}
        </Field>
        <Field id="telefone" label="Telefone" optional error={errors?.telefone}>
          {(aria) => <Input {...aria} {...bind("telefone")} type="tel" autoComplete="tel" />}
        </Field>
        <div className="flex flex-col gap-2">
          <span id="emoji-rotulo" className="text-body font-bold text-fg">
            Status <span className="font-normal text-fg-muted">(opcional)</span>
          </span>
          {/* Escolha única, que um segundo clique desfaz: as setas andam e Enter ou Espaço escolhem. */}
          <ToggleGroup.Root
            type="single"
            aria-labelledby="emoji-rotulo"
            value={values.emoji}
            onValueChange={(emoji) => setValues((current) => ({ ...current, emoji }))}
            className="flex flex-wrap gap-1"
          >
            {STATUS_EMOJIS.map(({ emoji, name }) => (
              <ToggleGroup.Item
                key={emoji}
                value={emoji}
                aria-label={name}
                className="flex size-9 items-center justify-center rounded-control border border-border text-title transition-colors duration-100 hover:bg-surface-subtle data-[state=on]:border-focus data-[state=on]:bg-mention-bg"
              >
                {emoji}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
          <input type="hidden" name="emoji" value={values.emoji} />
        </div>
        <Field id="status" label="Mensagem de status" optional error={errors?.status}>
          {(aria) => <Input {...aria} {...bind("status")} autoComplete="off" />}
        </Field>
        {state.status === "error" && state.general && (
          <p role="alert" className="text-small text-danger-fg">
            {state.general}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 px-6 pt-3 pb-5">
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" loading={pending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

/** Diálogo "Editar perfil" (frames `Diálogos / Editar perfil / ...`). O formulário só existe aberto: Cancelar descarta. */
export function EditProfileDialog({ profile, open, onOpenChange }: { profile: PersonProfile; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Editar perfil" description="Estas informações aparecem para todo o workspace." className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <EditProfileForm profile={profile} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
