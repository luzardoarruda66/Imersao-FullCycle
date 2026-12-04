"use client";

import { Moon, Sun } from "lucide-react";
import { useLayoutEffect } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, TOOLTIP_DELAY_MS } from "@/app/components/ui/tooltip";
import { applyStoredTheme, toggleTheme } from "@/lib/theme";

/** O texto do tema em uso. Os dois vão no HTML e o variant `dark` esconde um: o servidor não sabe o tema do sistema. */
function Label() {
  return (
    <>
      <span className="dark:hidden">Usar tema escuro</span>
      <span className="hidden dark:inline">Usar tema claro</span>
    </>
  );
}

/** `ThemeToggle`, no trilho: lua no tema claro, sol no escuro; o clique grava a escolha do tema oposto. */
export function ThemeToggle() {
  useLayoutEffect(applyStoredTheme, []);
  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <Tooltip>
        <TooltipTrigger
          type="button"
          onClick={toggleTheme}
          className="flex size-9 items-center justify-center rounded-control text-sidebar-fg transition-colors duration-100 hover:bg-sidebar-hover hover:text-sidebar-fg-strong"
        >
          <Moon size={18} aria-hidden className="dark:hidden" />
          <Sun size={18} aria-hidden className="hidden dark:block" />
          <span className="sr-only">
            <Label />
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">
          <Label />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
