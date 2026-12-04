"use client";

import { ListChecks } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { EmptyState } from "@/app/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { ACTIVITY_TABS, activityTab } from "@/lib/notifications";
import { NotificationList } from "./notification-list";

/** A tela Atividade (frames `Atividade / ...`). A aba fica na URL; sem ela, vale Todas. */
export function ActivityPage() {
  const pathname = usePathname();
  const tab = activityTab(useSearchParams().get("aba"));
  // A troca de aba só reescreve a URL: o Next a acompanha, sem pedir a página de novo ao servidor.
  const choose = (value: string) => window.history.replaceState(null, "", value === "todas" ? pathname : `${pathname}?aba=${value}`);

  return (
    <Tabs value={tab} onValueChange={choose} className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-header shrink-0 items-center border-b border-border px-5">
        <h1 className="text-title font-black text-fg">Atividade</h1>
      </header>
      <TabsList aria-label="Filtrar a atividade">
        {ACTIVITY_TABS.map(({ value, label }) => (
          <TabsTrigger key={value} value={value}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {ACTIVITY_TABS.map(({ value }) => (
        <TabsContent key={value} value={value} className="min-h-0 flex-1 overflow-y-auto">
          {value === "tarefas" ? (
            <EmptyState
              icon={ListChecks}
              title="Nenhuma tarefa delegada"
              description="Em uma conversa, mencione o @assistente e a pessoa — por exemplo “@assistente passa isso para @regina” — e a tarefa aparece aqui."
            />
          ) : (
            <NotificationList tab={value} />
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
