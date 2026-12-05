"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  // O Sonner traz as próprias cores e fonte; o aviso usa os tokens do produto, que já acompanham o tema.
  const tokens = {
    fontFamily: "var(--font-sans)",
    "--normal-bg": "var(--surface-raised)",
    "--normal-text": "var(--fg)",
    "--normal-border": "var(--border)",
  } as React.CSSProperties;
  // O Sonner fixa a cor do texto secundário no tema claro dele, que não é o nosso.
  return (
    <Sonner position="bottom-right" closeButton style={tokens} toastOptions={{ style: { fontSize: "var(--text-body)" }, classNames: { description: "!text-fg-muted" } }} />
  );
}
