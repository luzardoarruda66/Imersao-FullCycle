"use client";

import { THEME_SCRIPT } from "@/lib/theme";

/**
 * O script que aplica o tema antes da primeira pintura. O `type` muda no cliente para o React não o executar de novo
 * nem avisar sobre ele (guia do Next "preventing-flash-before-hydration").
 */
export function ThemeScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
