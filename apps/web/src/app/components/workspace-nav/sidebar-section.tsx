/** Linha da lateral (component `SidebarRow`): `h-7`, raio item. */
export const SIDEBAR_ROW = "flex h-7 w-full items-center gap-2 rounded-item px-2 text-body transition-colors duration-100";

/** Seção da lateral (component `SidebarSection`): o título nomeia a região, e os itens vão numa lista. */
export function SidebarSection({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `secao-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-0.5">
      <h2 id={id} className="px-2 py-1 text-small font-bold text-sidebar-fg">
        {title}
      </h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}
