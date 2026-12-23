import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentRequestError } from "./agent-request-error";

const ASSISTENTE = { id: "b-assistente", nome: "Assistente", usuario: "assistente" };

describe("AgentRequestError", () => {
  it("não recebeu", async () => {
    render(<AgentRequestError tipo="nao_recebido" agent={ASSISTENTE} />);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(await screen.findByText("O Assistente não recebeu o pedido. Mencione de novo.")).toBeInTheDocument();
  });

  it("limite de pedidos", async () => {
    render(<AgentRequestError tipo="limite" agent={ASSISTENTE} />);
    expect(await screen.findByText("Muitos pedidos em pouco tempo. Tente de novo em um minuto.")).toBeInTheDocument();
  });

  it("a região educada nasce vazia e o texto entra depois", () => {
    const markup = renderToStaticMarkup(<AgentRequestError tipo="limite" agent={ASSISTENTE} />);
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain("Muitos pedidos");
  });
});
