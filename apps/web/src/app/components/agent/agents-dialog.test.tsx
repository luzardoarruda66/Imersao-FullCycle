import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { SWRConfig } from "swr";
import { setAgentConnectionAction } from "@/app/actions/agents";
import type { Agent, AgentList } from "@/lib/agents";
import { AgentsDialog } from "./agents-dialog";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/realtime/realtime", () => ({ getRealtimeClient: () => ({ subscribe: () => () => {} }) }));
vi.mock("@/app/actions/agents", () => ({ setAgentConnectionAction: vi.fn() }));
vi.mock("@/app/actions/conversations", () => ({ openDirectAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const action = vi.mocked(setAgentConnectionAction);

const DESCRIPTION = "Assistente de IA do workspace. Por enquanto, apresenta-se e diz o que faz; resumos, tarefas e dados de vendas chegam nas próximas versões.";
const assistant = (conectado: boolean): Agent => ({ id: "b1", nome: "Assistente", usuario: "assistente", descricao: DESCRIPTION, conectado });
const LUIZ = { id: "p-luiz", nome: "Luiz Carlos", usuario: "luiz", cargo: "Tech Lead", presenca: "online" as const };
const list = (conectado: boolean, administradores = [LUIZ]): AgentList => ({ agentes: [assistant(conectado)], administradores });

const respond = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
let fetchMock: ReturnType<typeof vi.fn>;

function open(memberId: string, sessionAdmin = memberId === LUIZ.id) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AgentsDialog open onOpenChange={() => {}} memberId={memberId} sessionAdmin={sessionAdmin} />
    </SWRConfig>,
  );
}

const agentsList = () => screen.findByRole("list", { name: "Agentes" });

describe("AgentsDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn().mockResolvedValue(respond(list(false)));
    vi.stubGlobal("fetch", fetchMock);
  });

  describe("estados do administrador", () => {
    it("carregando enquanto a lista não chega, com o texto do administrador", async () => {
      fetchMock.mockReturnValue(new Promise(() => {}));
      open(LUIZ.id);
      const dialog = screen.getByRole("dialog", { name: "Agentes" });
      expect(dialog).toHaveAccessibleDescription("Conecte um agente ao workspace e mencione-o com @ em qualquer conversa.");
      expect(within(dialog).getByRole("status")).toHaveTextContent("Carregando agentes…");
      expect(fetchMock).toHaveBeenCalledWith("/api/agentes");
    });

    it("erro com 'Tentar de novo', que relê a lista", async () => {
      fetchMock.mockResolvedValueOnce(respond({}, 503));
      const user = userEvent.setup();
      open(LUIZ.id);
      expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar os agentes");
      expect(screen.getByText("Verifique sua conexão e tente de novo.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
      expect(await agentsList()).toBeInTheDocument();
    });

    it("vazio quando o catálogo não tem agentes", async () => {
      fetchMock.mockResolvedValue(respond({ agentes: [], administradores: [LUIZ] }));
      open(LUIZ.id);
      expect(await screen.findByText("Nenhum agente disponível")).toBeInTheDocument();
      expect(screen.getByText("Quando o administrador publicar agentes, eles aparecem aqui para conectar.")).toBeInTheDocument();
    });

    it("sem conectados: o aviso e o botão Conectar, com a descrição do catálogo", async () => {
      open(LUIZ.id);
      const agents = await agentsList();
      expect(screen.getByText("Nenhum agente conectado ainda. Conecte um para todo mundo poder mencioná-lo nas conversas.")).toBeInTheDocument();
      expect(within(agents).getByText("@assistente")).toBeInTheDocument();
      expect(within(agents).getByText(DESCRIPTION)).toBeInTheDocument();
      expect(within(agents).getByRole("button", { name: "Conectar Assistente" })).toBeEnabled();
      expect(screen.queryByRole("region", { name: "Administradores" })).not.toBeInTheDocument();
    });

    it("com conectado: o botão Desconectar e sem o aviso", async () => {
      fetchMock.mockResolvedValue(respond(list(true)));
      open(LUIZ.id);
      const agents = await agentsList();
      expect(within(agents).getByRole("button", { name: "Desconectar Assistente" })).toBeInTheDocument();
      expect(screen.queryByText(/Nenhum agente conectado ainda/)).not.toBeInTheDocument();
    });
  });

  describe("estados de quem não administra", () => {
    it("sem conectados: o aviso, o estado e os administradores com Perfil e Enviar mensagem", async () => {
      open("p-bia", true);
      const agents = await agentsList();
      expect(screen.getByRole("dialog", { name: "Agentes" })).toHaveAccessibleDescription(
        "Mencione um agente conectado com @ em qualquer conversa. Só administradores conectam ou desconectam agentes.",
      );
      expect(screen.getByText("Nenhum agente conectado ainda. Peça a quem administra o workspace para conectar.")).toBeInTheDocument();
      expect(within(agents).getByText("Não conectado")).toBeInTheDocument();
      expect(within(agents).queryByRole("button")).not.toBeInTheDocument();
      const admins = screen.getByRole("region", { name: "Administradores" });
      expect(admins).toHaveTextContent("Para conectar um agente, peça a um administrador.");
      expect(within(admins).getByRole("link", { name: "Luiz Carlos" })).toHaveAttribute("href", "/pessoas/p-luiz");
      expect(within(admins).getByText("@luiz · Tech Lead")).toBeInTheDocument();
      expect(within(admins).getByRole("button", { name: "Enviar mensagem" })).toBeInTheDocument();
    });

    it("com conectado: o estado Conectado", async () => {
      fetchMock.mockResolvedValue(respond(list(true)));
      open("p-bia");
      expect(within(await agentsList()).getByText("Conectado")).toBeInTheDocument();
    });

    it("sem administradores: o texto da operação", async () => {
      fetchMock.mockResolvedValue(respond(list(true, [])));
      open("p-bia");
      await agentsList();
      expect(screen.getByRole("region", { name: "Administradores" })).toHaveTextContent(
        "Ainda não há administrador no workspace. Fale com quem opera a instalação para conectar um agente.",
      );
    });
  });

  describe("conectar, erro e sem papel", () => {
    it("o botão fica em Conectando e, no sucesso, o agente passa a conectado", async () => {
      let resolve!: (value: Awaited<ReturnType<typeof setAgentConnectionAction>>) => void;
      action.mockReturnValue(new Promise((done) => (resolve = done)));
      const user = userEvent.setup();
      open(LUIZ.id);
      const agents = await agentsList();
      await user.click(within(agents).getByRole("button", { name: "Conectar Assistente" }));
      expect(within(agents).getByRole("button", { name: "Conectar Assistente" })).toBeDisabled();
      expect(action).toHaveBeenCalledWith("b1", true);
      resolve({ status: "ok", agente: assistant(true) });
      expect(await within(agents).findByRole("button", { name: "Desconectar Assistente" })).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("no erro, mostra o texto de Erro ao conectar e o agente continua desconectado", async () => {
      action.mockResolvedValue({ status: "error", code: "indisponivel", message: "Não foi possível conectar o agente" });
      const user = userEvent.setup();
      open(LUIZ.id);
      await user.click(within(await agentsList()).getByRole("button", { name: "Conectar Assistente" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não foi possível conectar o agente"));
      expect(screen.getByRole("button", { name: "Conectar Assistente" })).toBeEnabled();
    });

    it("sem papel, mostra o texto de Sem papel ao conectar e relê a lista", async () => {
      action.mockResolvedValue({ status: "error", code: "somente_administrador", message: "Só administradores conectam agentes" });
      const user = userEvent.setup();
      open(LUIZ.id);
      await user.click(within(await agentsList()).getByRole("button", { name: "Conectar Assistente" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Só administradores conectam agentes"));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    });
  });

  describe("desconectar com confirmação", () => {
    beforeEach(() => fetchMock.mockResolvedValue(respond(list(true))));

    it("pede confirmação, fica em Enviando e desconecta", async () => {
      let resolve!: (value: Awaited<ReturnType<typeof setAgentConnectionAction>>) => void;
      action.mockReturnValue(new Promise((done) => (resolve = done)));
      const user = userEvent.setup();
      open(LUIZ.id);
      await user.click(within(await agentsList()).getByRole("button", { name: "Desconectar Assistente" }));
      const confirm = screen.getByRole("alertdialog", { name: "Desconectar Assistente?" });
      expect(confirm).toHaveAccessibleDescription(
        "Ninguém mais vai conseguir mencionar @assistente nas conversas. As mensagens que ele já escreveu continuam lá, e você pode conectar de novo quando quiser. Os pedidos que ele estiver atendendo param na hora.",
      );
      expect(within(confirm).getByRole("button", { name: "Cancelar" })).toHaveFocus();
      await user.click(within(confirm).getByRole("button", { name: "Desconectar" }));
      expect(action).toHaveBeenCalledWith("b1", false);
      expect(within(confirm).getByRole("button", { name: "Cancelar" })).toBeDisabled();
      resolve({ status: "ok", agente: assistant(false) });
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Conectar Assistente" })).toBeInTheDocument();
    });

    it("Cancelar fecha sem pedir nada", async () => {
      const user = userEvent.setup();
      open(LUIZ.id);
      await user.click(within(await agentsList()).getByRole("button", { name: "Desconectar Assistente" }));
      await user.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(action).not.toHaveBeenCalled();
    });

    it("no erro, fecha a confirmação e mostra o texto de Erro ao desconectar", async () => {
      action.mockResolvedValue({ status: "error", code: "indisponivel", message: "Não foi possível desconectar o agente" });
      const user = userEvent.setup();
      open(LUIZ.id);
      await user.click(within(await agentsList()).getByRole("button", { name: "Desconectar Assistente" }));
      await user.click(screen.getByRole("button", { name: "Desconectar" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não foi possível desconectar o agente"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Desconectar Assistente" })).toBeInTheDocument();
    });
  });
});
