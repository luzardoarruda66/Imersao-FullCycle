import { act, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { RailNav } from "./rail-nav";

const realtime = vi.hoisted(() => ({ listeners: new Map<string, (event: unknown) => void>() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (type: string, listener: (event: unknown) => void) => {
      realtime.listeners.set(type, listener);
      return () => {};
    },
  }),
}));

describe("RailNav", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("mostra o total de não lidas no item Atividade, sem selo em zero, e acompanha o evento", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ todas: 0, mencoes: 0, diretas: 0 }));
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <RailNav />
      </SWRConfig>,
    );
    expect(screen.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Atividade" })).toHaveTextContent(/^Atividade$/);
    await act(async () => realtime.listeners.get("notificacao_criada")!({ dados: { nao_lidas: { todas: 3, mencoes: 1, diretas: 2 } } }));
    expect(screen.getByRole("link", { name: "Atividade, 3 notificações não lidas" })).toHaveTextContent("3");
    await act(async () => realtime.listeners.get("notificacoes_lidas")!({ dados: { nao_lidas: { todas: 0, mencoes: 0, diretas: 0 } } }));
    expect(screen.getByRole("link", { name: "Atividade" })).toHaveTextContent(/^Atividade$/);
  });
});
