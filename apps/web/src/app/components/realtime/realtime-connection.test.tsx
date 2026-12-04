import { act, render, screen } from "@testing-library/react";
import { PresenceDot } from "@/app/components/ui/presence-dot";
import { usePresence } from "@/lib/presence";
import { RealtimeConnection } from "./realtime-connection";

const refresh = vi.fn();
const listeners = new Map<string, (event: unknown) => void>();
let state = "connecting";
let onState = () => {};
vi.mock("next/navigation", () => {
  const router = { refresh: () => refresh() };
  return { useRouter: () => router };
});
vi.mock("@/lib/realtime/realtime", () => ({
  getRealtimeClient: () => ({
    subscribe: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, listener);
      return () => listeners.delete(type);
    },
    subscribeState: (listener: () => void) => {
      onState = listener;
      return () => {};
    },
    getState: () => state,
    start: vi.fn(),
    stop: vi.fn(),
  }),
}));

const become = (next: string) =>
  act(() => {
    state = next;
    onState();
  });

function Dot() {
  const presence = usePresence("p1", "ausente");
  return presence ? <PresenceDot presence={presence} /> : null;
}

describe("RealtimeConnection e a presença", () => {
  it("aplica presenca_alterada sobre a leitura e, a cada conexão, descarta o aplicado e relê", () => {
    render(
      <>
        <RealtimeConnection />
        <Dot />
      </>,
    );
    expect(screen.getByRole("img", { name: "Ausente" })).toBeInTheDocument();
    become("connected");
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => listeners.get("presenca_alterada")!({ dados: { id: "p1", presenca: "online" } }));
    expect(screen.getByRole("img", { name: "Disponível" })).toBeInTheDocument();

    become("connected");
    expect(refresh).toHaveBeenCalledTimes(1);
    become("reconnecting");
    become("connected");
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("img", { name: "Ausente" })).toBeInTheDocument();
  });
});
