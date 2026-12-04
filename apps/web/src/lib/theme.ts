/**
 * A escolha de tema (design system, "Tema claro e escuro"): um cookie com `light` ou `dark`, aplicado no atributo
 * `data-theme` do `<html>`. Sem escolha, o atributo não existe e o CSS segue o sistema.
 */
export type Theme = "light" | "dark";

export const THEME_COOKIE = "tema";
/** Um ano (LLD, "Valores e configuração"). */
export const THEME_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/** Roda no `<head>`, antes da primeira pintura: por isso é texto, sem depender do pacote do cliente. */
export const THEME_SCRIPT = `(function(){var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);if(m)document.documentElement.setAttribute("data-theme",m[1])})()`;

function storedTheme(): Theme | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)`));
  return (match?.[1] as Theme | undefined) ?? null;
}

/** Repõe a escolha gravada: no modo de desenvolvimento, o React remonta o `<html>` sem o que o script pôs. */
export function applyStoredTheme() {
  const theme = storedTheme();
  if (theme) document.documentElement.dataset.theme = theme;
}

/** Grava e aplica o tema oposto ao que está em uso, venha ele da escolha ou do sistema. */
export function toggleTheme() {
  const inUse = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next: Theme = inUse === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_MAX_AGE_SECONDS}; SameSite=Lax`;
}
