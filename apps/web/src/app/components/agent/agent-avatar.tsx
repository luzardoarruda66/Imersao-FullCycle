import { cva, type VariantProps } from "class-variance-authority";
import { Bot } from "lucide-react";
import { cn } from "@/app/utils/cn";

const agentAvatarVariants = cva("inline-flex shrink-0 items-center justify-center text-sidebar-fg-strong", {
  variants: {
    size: {
      xs: "size-5 rounded-control",
      md: "size-9 rounded-item",
    },
    surface: {
      default: "bg-sidebar",
      field: "bg-sidebar-field",
    },
  },
  defaultVariants: { size: "md", surface: "default" },
});

const ICON_SIZES = { xs: 12, md: 20 } as const;

/** Component `AgentAvatar`: o robô (`Bot`) distingue agentes de pessoas; decorativo, o nome vai ao lado. */
export function AgentAvatar({ size, surface, className }: VariantProps<typeof agentAvatarVariants> & { className?: string }) {
  return (
    <span aria-hidden className={cn(agentAvatarVariants({ size, surface }), className)}>
      <Bot size={ICON_SIZES[size ?? "md"]} />
    </span>
  );
}
