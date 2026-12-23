import { render, screen, within } from "@testing-library/react";
import { AgentText } from "./agent-text";

describe("AgentText", () => {
  it("desenha os blocos e nunca HTML", () => {
    const text = [
      "# Resumo",
      "- login",
      "- canal",
      "",
      "| Quem | O quê |",
      "| --- | --- |",
      "| Ana | Histórico |",
      "",
      "Veja <img src=x onerror=alert(1)> e <b>isto</b>.",
    ].join("\n");
    const { container } = render(<AgentText text={text} />);

    expect(screen.getByRole("heading", { name: "Resumo" })).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["login", "canal"]);
    expect(screen.getByRole("columnheader", { name: "Quem" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Histórico" })).toBeInTheDocument();
    expect(screen.getByText("Veja <img src=x onerror=alert(1)> e <b>isto</b>.")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });
});
