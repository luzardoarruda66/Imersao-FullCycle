"use client";

import { Bell, BellOff } from "lucide-react";
import { useSyncExternalStore } from "react";
import { DropdownMenuItem } from "@/app/components/ui/dropdown-menu";
import {
  browserNotifications,
  notificationsEnabled,
  setNotificationsEnabled,
  subscribeNotificationsEnabled,
  type BrowserNotifications,
} from "@/lib/browser-notifications";

/**
 * O item do menu do usuário que liga e desliga o aviso do navegador (frames "Casca / Menu do usuário"). A permissão só
 * é pedida quando a pessoa liga. A permissão é lida a cada abertura do menu, que é quando o item existe.
 */
export function BrowserNotificationsItem({ browser = browserNotifications }: { browser?: BrowserNotifications }) {
  const enabled = useSyncExternalStore(subscribeNotificationsEnabled, notificationsEnabled, () => false);
  const permission = browser.permission();

  if (permission === undefined) {
    return (
      <DropdownMenuItem disabled className="cursor-default opacity-50">
        <BellOff size={16} aria-hidden />
        Navegador sem suporte a notificações
      </DropdownMenuItem>
    );
  }
  if (enabled && permission === "granted") {
    return (
      <DropdownMenuItem onSelect={() => setNotificationsEnabled(false)}>
        <BellOff size={16} aria-hidden />
        Desativar notificações do navegador
      </DropdownMenuItem>
    );
  }
  return (
    // Bloqueadas, o pedido volta negado na hora; se a pessoa liberou nas configurações do navegador, ele liga.
    <DropdownMenuItem
      className="group h-auto min-h-8 py-1"
      onSelect={() => void browser.requestPermission().then((result) => setNotificationsEnabled(result === "granted"))}
    >
      <Bell size={16} aria-hidden />
      <span className="flex flex-col">
        Ativar notificações do navegador
        {permission === "denied" && (
          <span className="text-caption text-fg-muted group-data-[highlighted]:text-sidebar-on-active">Bloqueadas neste navegador</span>
        )}
      </span>
    </DropdownMenuItem>
  );
}
