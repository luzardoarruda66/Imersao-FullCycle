"use client";

import { Bell, House, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/app/utils/cn";

function RailLink({ href, icon: Icon, label, active }: { href: string; icon: LucideIcon; label: string; active: boolean }) {
  return (
    <li className="w-full">
      <Link href={href} aria-current={active ? "page" : undefined} className="group flex w-full flex-col items-center gap-1 py-1">
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-card transition-colors duration-100",
            active ? "bg-sidebar-field text-sidebar-fg-strong" : "text-sidebar-fg group-hover:bg-sidebar-field",
          )}
        >
          <Icon size={20} aria-hidden />
        </span>
        <span className="text-caption font-bold text-sidebar-fg">{label}</span>
      </Link>
    </li>
  );
}

/** As seções do trilho: Início (as conversas e o resto) e Atividade. */
export function RailNav() {
  const activity = usePathname() === "/atividade";
  return (
    <ul className="flex w-full flex-col gap-2 pt-4">
      <RailLink href="/" icon={House} label="Início" active={!activity} />
      <RailLink href="/atividade" icon={Bell} label="Atividade" active={activity} />
    </ul>
  );
}
