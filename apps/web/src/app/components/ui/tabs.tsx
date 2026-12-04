"use client";

import { Tabs as Radix } from "radix-ui";
import { cn } from "@/app/utils/cn";

export const Tabs = Radix.Root;
export const TabsContent = Radix.Content;

export function TabsList({ className, ...props }: React.ComponentProps<typeof Radix.List>) {
  return <Radix.List className={cn("flex shrink-0 gap-4 border-b border-border-subtle px-5", className)} {...props} />;
}

/** Component `TabsTrigger`: a aba ativa tem sublinhado `primary` de 2 px. */
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof Radix.Trigger>) {
  return (
    <Radix.Trigger
      className={cn(
        "flex h-9 items-center gap-2 border-b-2 border-transparent text-small font-bold text-fg-muted transition-colors duration-100 hover:text-fg data-[state=active]:border-primary data-[state=active]:text-fg",
        className,
      )}
      {...props}
    />
  );
}
