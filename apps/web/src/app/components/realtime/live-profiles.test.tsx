import { act, render, screen } from "@testing-library/react";
import type { ChatMessage } from "chat-events";
import { MessageList } from "@/app/components/conversation/message-list";
import { PersonProfile } from "@/app/components/person/person-profile";
import { Sidebar } from "@/app/components/workspace-nav/sidebar";
import { UserMenu } from "@/app/components/workspace-nav/user-menu";
import { applyProfile, clearProfiles } from "@/lib/live-profiles";
import type { PersonProfile as Profile } from "@/lib/people";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/conversations", () => ({ openDirectAction: vi.fn(), createChannelAction: vi.fn() }));
vi.mock("@/app/actions/agents", () => ({ setAgentConnectionAction: vi.fn() }));
vi.mock("@/app/actions/session", () => ({ signOutAction: vi.fn() }));
vi.mock("@/app/actions/profile", () => ({ updateProfileAction: vi.fn() }));
vi.mock("@/app/actions/password", () => ({ changePasswordAction: vi.fn() }));
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({ subscribe: () => () => {}, subscribeState: () => () => {}, getState: () => "conectado" }),
}));

const BEFORE: Profile = { id: "p1", nome: "Ana", usuario: "ana", cargo: null, telefone: null, emoji: null, status: null };
const AFTER: Profile = { ...BEFORE, nome: "Bruna Lima", cargo: "Designer", emoji: "🌴", status: "De férias" };
const author = { id: "p1", nome: "Ana", usuario: "ana" };
const message: ChatMessage = {
  id: "m2",
  conversa_id: "c1",
  autor: author,
  texto: "respondendo",
  criada_em: "2026-12-04T12:00:00.000Z",
  mencoes: [],
  citacao: { id: "m1", autor: author, trecho: "antes", apagada: false },
  editada_em: null,
  apagada: false,
};

describe("perfil_atualizado na tela", () => {
  afterEach(() => act(() => clearProfiles()));

  it("troca o nome e o emoji no autor e na citação das mensagens carregadas", () => {
    render(<MessageList messages={[message]} intro={null} />);
    act(() => applyProfile(AFTER));
    expect(screen.getByRole("button", { name: /Ir para a mensagem de Bruna Lima\./ })).toBeInTheDocument();
    expect(screen.getAllByText("Bruna Lima")).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Palmeira" })).toHaveLength(2);
    expect(screen.queryByText("Ana")).not.toBeInTheDocument();
  });

  it("troca na conversa direta da lateral, no Perfil aberto e no avatar do trilho", () => {
    const direct = { id: "c1", tipo: "direta" as const, nome: "Ana", pessoa_id: "p1", emoji: null, presenca: "online" as const, nao_lidas: 0, mencoes: 0 };
    render(
      <>
        <Sidebar list={{ canais_publicos: [], canais_privados: [], diretas: [direct] }} agents={null} memberId="p9" administrador={false} />
        <PersonProfile person={{ ...BEFORE, presenca: "online" }} isSelf />
        <UserMenu profile={{ ...BEFORE, presenca: "online" }} />
      </>,
    );
    act(() => applyProfile(AFTER));
    expect(screen.getByRole("link", { name: /Disponível.*Bruna Lima.*Palmeira/ })).toBeInTheDocument();
    // A presença, que o evento de Perfil não traz, continua a da leitura.
    expect(screen.getByText("Disponível")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Bruna Lima" })).toBeInTheDocument();
    expect(screen.getByText("🌴 De férias")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Menu do usuário, Bruna Lima/ })).toBeInTheDocument();
  });

  it("o Perfil de outra pessoa não muda", () => {
    render(<PersonProfile person={{ ...BEFORE, id: "p2" }} isSelf={false} />);
    act(() => applyProfile(AFTER));
    expect(screen.getByRole("heading", { level: 2, name: "Ana" })).toBeInTheDocument();
  });
});
