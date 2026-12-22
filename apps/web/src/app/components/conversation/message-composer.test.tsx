import type { ChatMessage } from "chat-events";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sendMessageAction } from "@/app/actions/conversations";
import { MessageComposer } from "./message-composer";

vi.mock("@/app/actions/conversations", () => ({ sendMessageAction: vi.fn() }));
const action = vi.mocked(sendMessageAction);

const sent: ChatMessage = {
  id: "m1",
  conversa_id: "c1",
  autor: { id: "p1", nome: "Ana", usuario: "ana" },
  texto: "oi",
  mencoes: [], citacao: null, editada_em: null, apagada: false,
  criada_em: "2026-11-24T10:00:00.000Z",
};

const PLACEHOLDER = "Mensagem para #geral";

function setup() {
  const onSent = vi.fn();
  const user = userEvent.setup();
  render(<MessageComposer conversationId="c1" placeholder={PLACEHOLDER} onSent={onSent} />);
  return { user, onSent, field: screen.getByRole("textbox", { name: PLACEHOLDER }) };
}

describe("MessageComposer", () => {
  beforeEach(() => action.mockReset());

  it("envia com Enter, entrega a mensagem gravada e limpa o campo", async () => {
    action.mockResolvedValue({ status: "sent", agentesDesconectados: [], pedidosRecusados: [], message: sent });
    const { user, onSent, field } = setup();
    await user.type(field, "oi{Enter}");
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(sent, []));
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0]![0]).toBe("c1");
    expect(Object.fromEntries(action.mock.calls[0]![2])).toEqual({ texto: "oi", envio_id: expect.any(String), fuso: expect.any(String) });
    await waitFor(() => expect(field).toHaveValue(""));
  });

  it("o envio leva o fuso do navegador", async () => {
    action.mockResolvedValue({ status: "sent", agentesDesconectados: [], pedidosRecusados: [], message: sent });
    const { user, field } = setup();
    await user.type(field, "oi{Enter}");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action.mock.calls[0]![2].get("fuso")).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("entrega os desconectados e os pedidos recusados como avisos da mensagem", async () => {
    const relatorio = { id: "b-relatorio", nome: "Relatório", usuario: "relatorio" };
    const assistente = { id: "b-assistente", nome: "Assistente", usuario: "assistente" };
    action.mockResolvedValue({
      status: "sent",
      agentesDesconectados: [relatorio],
      pedidosRecusados: [{ id: "r1", agente: assistente, motivo: "limite" }],
      message: sent,
    });
    const { user, onSent, field } = setup();
    await user.type(field, "oi{Enter}");
    await waitFor(() =>
      expect(onSent).toHaveBeenCalledWith(sent, [
        { tipo: "desconectado", agente: relatorio },
        { tipo: "limite", agente: assistente },
      ]),
    );
  });

  it("quebra a linha com Shift+Enter, sem enviar", async () => {
    const { user, field } = setup();
    await user.type(field, "linha 1{Shift>}{Enter}{/Shift}linha 2");
    expect(field).toHaveValue("linha 1\nlinha 2");
    expect(action).not.toHaveBeenCalled();
  });

  it("não envia mensagem vazia nem só de espaços, e o botão fica desabilitado", async () => {
    const { user, field } = setup();
    expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
    await user.type(field, "   {Enter}");
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
  });

  it("envia pelo botão", async () => {
    action.mockResolvedValue({ status: "sent", agentesDesconectados: [], pedidosRecusados: [], message: sent });
    const { user, field } = setup();
    await user.type(field, "oi");
    await user.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  });

  it("avisa que passou de 4.000 caracteres e não envia, com Enter nem pelo botão", async () => {
    const { user, field } = setup();
    await user.click(field);
    await user.paste("a".repeat(4001));
    expect(await screen.findByRole("alert")).toHaveTextContent("A mensagem passa de 4.000 caracteres");
    expect(field).toBeInvalid();
    expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(action).not.toHaveBeenCalled();
  });

  it("aceita exatamente 4.000 caracteres", async () => {
    const { user, field } = setup();
    await user.click(field);
    await user.paste("a".repeat(4000));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeEnabled();
  });

  it("mostra a falha e mantém o texto quando o envio não chega à API", async () => {
    action.mockResolvedValue({ status: "error", message: "Não foi possível enviar a mensagem. Verifique a conexão e tente de novo. O texto foi mantido." });
    const { user, onSent, field } = setup();
    await user.type(field, "meu texto importante{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("O texto foi mantido");
    expect(field).toHaveValue("meu texto importante");
    expect(onSent).not.toHaveBeenCalled();
  });
});

describe("MessageComposer: identificador de envio", () => {
  beforeEach(() => action.mockReset());
  const failed = { status: "error", message: "Não foi possível enviar." } as const;
  const sendIds = () => action.mock.calls.map((call) => call[2].get("envio_id"));
  const retry = async (user: ReturnType<typeof userEvent.setup>, field: HTMLElement, calls: number) => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeEnabled());
    await user.type(field, "{Enter}");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(calls));
  };

  it("reusa o identificador ao tentar de novo e gera outro para a mensagem seguinte", async () => {
    action.mockResolvedValueOnce(failed).mockResolvedValue({ status: "sent", agentesDesconectados: [], pedidosRecusados: [], message: sent });
    const { user, field } = setup();
    await user.type(field, "oi{Enter}");
    await screen.findByRole("alert");
    await retry(user, field, 2);
    await waitFor(() => expect(field).toHaveValue(""));
    await user.type(field, "oi{Enter}");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(3));
    const [first, second, next] = sendIds();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
    expect(next).not.toBe(first);
  });

  it("gera outro identificador se o texto mudou depois da falha, para a mudança não se perder", async () => {
    action.mockResolvedValue(failed);
    const { user, field } = setup();
    await user.type(field, "oi{Enter}");
    await screen.findByRole("alert");
    await user.type(field, " de novo");
    await retry(user, field, 2);
    const [first, second] = sendIds();
    expect(second).not.toBe(first);
  });

  it("com a rede fora, avisa, mantém o texto e reusa o identificador", async () => {
    action.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ status: "sent", agentesDesconectados: [], pedidosRecusados: [], message: sent });
    const { user, field, onSent } = setup();
    await user.type(field, "oi{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível enviar a mensagem.");
    expect(field).toHaveValue("oi");
    await retry(user, field, 2);
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(sent, []));
    const [first, second] = sendIds();
    expect(second).toBe(first);
  });
});
