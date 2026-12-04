import { cn } from "@/app/utils/cn";
import { STATUS_EMOJIS } from "@/lib/people";

/** O emoji de status ao lado do nome (frames da seção "Status"); sem emoji, nada. O leitor de tela diz o nome dele. */
export function StatusEmoji({ emoji, className }: { emoji: string | null | undefined; className?: string }) {
  if (!emoji) return null;
  const name = STATUS_EMOJIS.find((item) => item.emoji === emoji)?.name ?? "Status";
  return (
    <span role="img" aria-label={name} className={cn("shrink-0 font-normal", className)}>
      {emoji}
    </span>
  );
}
