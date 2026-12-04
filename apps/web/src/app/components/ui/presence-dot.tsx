"use client";

import type { Presence } from "chat-events";
import { Avatar } from "@/app/components/ui/avatar";
import { cn } from "@/app/utils/cn";
import { usePresence } from "@/lib/presence";

export const PRESENCE_LABELS: Record<Presence, string> = { online: "Disponível", ausente: "Ausente" };

/**
 * Component `PresenceDot`: cheia é disponível, anel vazado é ausente, para não depender de cor. O leitor de tela ouve o
 * nome; com o texto já escrito ao lado, `decorative` a tira da leitura.
 */
export function PresenceDot({ presence, decorative = false, className }: { presence: Presence; decorative?: boolean; className?: string }) {
  return (
    <span
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": PRESENCE_LABELS[presence] })}
      data-presenca={presence}
      className={cn(
        "block size-2.5 shrink-0 rounded-pill",
        presence === "online" ? "bg-presence-online" : "border-2 border-presence-away",
        className,
      )}
    />
  );
}

const BACKDROPS = { sidebar: "bg-sidebar ring-sidebar", raised: "bg-surface-raised ring-surface-raised", chrome: "bg-chrome ring-chrome" };

/** Component `UserAvatar`: o avatar com a bolinha no canto, recortada do fundo em que está (`backdrop`). */
export function PresenceAvatar({
  personId,
  name,
  presence: read,
  size,
  backdrop,
}: {
  personId: string | undefined;
  name: string;
  presence: Presence | undefined;
  backdrop: keyof typeof BACKDROPS;
} & Pick<React.ComponentProps<typeof Avatar>, "size">) {
  const presence = usePresence(personId, read);
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={name} size={size} />
      {presence && (
        <span className={cn("absolute -right-0.5 -bottom-0.5 rounded-pill ring-2", BACKDROPS[backdrop])}>
          <PresenceDot presence={presence} />
        </span>
      )}
    </span>
  );
}
