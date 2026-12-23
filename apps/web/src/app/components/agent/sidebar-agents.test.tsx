import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Agent, AgentList } from "@/lib/agents";
import { SidebarAgents } from "./sidebar-agents";

const handlers: Record<string, (event: unknown) => void> = {};
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    getState: () => "connected",
    subscribeState: () => () => {},
    subscribe: (type: string, callback: (event: unknown) => void) => {
      handlers[type] = callback;
      return () => {};
    },
  }),
}));
vi.mock("@/app/actions/agents", () => ({ setAgentConnectionAction: vi.fn() }));
vi.mock("@/app/actions/conversations", () => ({ openDirectAction: vi.fn() }));

const agent = (id: string, nome: string, conectado: boolean): Agent => ({ id, nome, usuario: id, descricao: "Ajuda.", conectado });
const LUIZ = { id: "p-luiz", nome: "Luiz Carlos", usuario: "luiz", cargo: null, presenca: "online" as const };
const list = (...agentes: Agent[]): AgentList => ({ agentes, administradores: [LUIZ] });

const respond = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
let fetchMock: ReturnType<typeof vi.fn>;

function sidebar(initial: AgentList | null, memberId = LUIZ.id, sessionAdmin = memberId === LUIZ.id) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SidebarAgents initial={initial} memberId={memberId} sessionAdmin={sessionAdmin} />
    </SWRConfig>,
  );
}

// Com o diálogo aberto, o resto da página fica `aria-hidden`.
const section = (hidden = false) => screen.getByRole("region", { name: "Agentes", hidden });
const updated = (dados: { id: string; nome: string; usuario: string; conectado: boolean }) => ({ tipo: "agente_atualizado", dados });

describe("SidebarAgents", () => {
  beforeEach(() => {
    for (const key of Object.keys(handlers)) delete handlers[key];
    fetchMock = vi.fn().mockResolvedValue(respond(list(agent("b1", "Assistente", false))));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("os quatro estados da ação e a lista indisponível", () => {
    const none = sidebar(list(agent("b1", "Assistente", false), agent("b2", "Vendas", false)));
    expect(within(section()).getByRole("button", { name: "Conectar agentes, 2 agentes desconectados" })).toBeInTheDocument();
    expect(within(section()).getAllByRole("listitem")).toHaveLength(1);
    none.unmount();

    const some = sidebar(list(agent("b1", "Assistente", true), agent("b2", "Vendas", false)));
    expect(within(section()).getByText("Assistente")).toBeInTheDocument();
    expect(within(section()).queryByText("Vendas")).not.toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: "Adicionar agente" })).toBeInTheDocument();
    some.unmount();

    const all = sidebar(list(agent("b1", "Assistente", true)));
    expect(within(section()).getByRole("button", { name: "Gerenciar agentes" })).toBeInTheDocument();
    all.unmount();

    const member = sidebar(list(agent("b1", "Assistente", true)), "p-bia", true);
    expect(within(section()).getByText("Assistente")).toBeInTheDocument();
    expect(within(section()).getByRole("button", { name: "Ver agentes" })).toBeInTheDocument();
    member.unmount();

    const unavailableAdmin = sidebar(null, LUIZ.id, true);
    expect(within(section()).getAllByRole("listitem")).toHaveLength(1);
    expect(within(section()).getByRole("button", { name: "Gerenciar agentes" })).toBeInTheDocument();
    unavailableAdmin.unmount();

    sidebar(null, "p-bia", false);
    expect(within(section()).getByRole("button", { name: "Ver agentes" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a ação abre o diálogo Agentes por clique e por teclado", async () => {
    const user = userEvent.setup();
    sidebar(list(agent("b1", "Assistente", false)));
    await user.click(screen.getByRole("button", { name: /Conectar agentes/ }));
    expect(screen.getByRole("dialog", { name: "Agentes" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    screen.getByRole("button", { name: /Conectar agentes/ }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Agentes" })).toBeInTheDocument();
  });

  it("agente_atualizado muda a lateral e o diálogo sem nova requisição", async () => {
    const user = userEvent.setup();
    sidebar(list(agent("b1", "Assistente", false)));
    await user.click(screen.getByRole("button", { name: /Conectar agentes/ }));
    const dialog = screen.getByRole("dialog", { name: "Agentes" });
    await within(dialog).findByRole("button", { name: "Conectar Assistente" });
    const calls = fetchMock.mock.calls.length;

    act(() => handlers.agente_atualizado!(updated({ id: "b1", nome: "Assistente", usuario: "b1", conectado: true })));
    expect(await within(dialog).findByRole("button", { name: "Desconectar Assistente" })).toBeInTheDocument();
    expect(within(section(true)).getByText("Assistente")).toBeInTheDocument();
    expect(within(section(true)).getByRole("button", { name: "Gerenciar agentes", hidden: true })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it("um agente que a lista não tem faz a lista ser relida", async () => {
    sidebar(list(agent("b1", "Assistente", false)));
    fetchMock.mockResolvedValue(respond(list(agent("b1", "Assistente", false), agent("b2", "Vendas", true))));
    act(() => handlers.agente_atualizado!(updated({ id: "b2", nome: "Vendas", usuario: "b2", conectado: true })));
    expect(await within(section()).findByText("Vendas")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/agentes");
  });
});
