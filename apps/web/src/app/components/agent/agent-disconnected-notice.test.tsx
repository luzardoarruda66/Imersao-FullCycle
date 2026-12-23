import { act, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { useEffect } from "react";
import { SWRConfig, useSWRConfig, type ScopedMutator } from "swr";
import { AGENTS_KEY, type AgentAdmin, type AgentList } from "@/lib/agents";
import { AgentDisconnectedNotice } from "./agent-disconnected-notice";

const admin = (id: string, nome: string): AgentAdmin => ({ id, nome, usuario: id, cargo: null, presenca: "online" });
const LUIZ = admin("p-luiz", "Luiz Carlos");
const ANA = admin("p-ana", "Ana Souza");
const RELATORIO = { id: "b-relatorio", nome: "Relatório", usuario: "relatorio" };
const withAdmins = (...administradores: AgentAdmin[]): AgentList => ({ agentes: [], administradores });

let mutateCache: ScopedMutator;
function CacheHandle() {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    mutateCache = mutate;
  }, [mutate]);
  return null;
}

async function notice(list: AgentList | null, memberId = "p-bia") {
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <CacheHandle />
      <AgentDisconnectedNotice agent={RELATORIO} memberId={memberId} />
    </SWRConfig>,
  );
  if (list) act(() => void mutateCache(AGENTS_KEY, list, { revalidate: false }));
  await screen.findByText(/não está conectado/);
}

describe("AgentDisconnectedNotice", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a região educada nasce vazia e o texto entra depois, para o leitor de tela anunciar", async () => {
    const markup = renderToStaticMarkup(
      <SWRConfig value={{ provider: () => new Map() }}>
        <AgentDisconnectedNotice agent={RELATORIO} memberId="p-bia" />
      </SWRConfig>,
    );
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain("não está conectado");

    await notice(withAdmins(LUIZ));
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("O Relatório não está conectado. Peça a Luiz Carlos.");
  });

  it("com administradores", async () => {
    await notice(withAdmins(LUIZ, ANA));
    expect(screen.getByRole("status")).toHaveTextContent("O Relatório não está conectado. Peça a Luiz Carlos ou Ana Souza.");
  });

  it("sem administrador", async () => {
    await notice(withAdmins());
    expect(screen.getByRole("status")).toHaveTextContent(
      "O Relatório não está conectado. Fale com quem opera a instalação para conectar um agente.",
    );
  });

  it("quem enviou é o único administrador ou a lista não carregou", async () => {
    await notice(withAdmins(LUIZ), LUIZ.id);
    expect(screen.getByRole("status")).toHaveTextContent(/^O Relatório não está conectado\.$/);
  });

  it("sem a lista no cache, diz só que o agente não está conectado", async () => {
    await notice(null);
    expect(screen.getByRole("status")).toHaveTextContent(/^O Relatório não está conectado\.$/);
  });

  it("os administradores vêm do SWR, sem leitura própria", async () => {
    await notice(withAdmins(LUIZ));
    expect(screen.getByRole("status")).toHaveTextContent("Peça a Luiz Carlos.");
    act(() => void mutateCache(AGENTS_KEY, withAdmins(ANA), { revalidate: false }));
    expect(screen.getByRole("status")).toHaveTextContent("Peça a Ana Souza.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
