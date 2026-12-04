import { relativeTime } from "./relative-time";

describe("relativeTime", () => {
  const now = Date.parse("2026-03-20T12:00:00Z");
  const ago = (ms: number) => relativeTime(new Date(now - ms).toISOString(), now);

  it("diz há quanto tempo, na maior unidade inteira", () => {
    expect(ago(0)).toBe("agora");
    expect(ago(59_999)).toBe("agora");
    expect(ago(60_000)).toBe("há 1 min");
    expect(ago(59 * 60_000)).toBe("há 59 min");
    expect(ago(3_600_000)).toBe("há 1 h");
    expect(ago(86_400_000)).toBe("há 1 dia");
    expect(ago(6 * 86_400_000)).toBe("há 6 dias");
  });

  it("depois de uma semana, a data; um relógio atrasado vira agora", () => {
    expect(ago(8 * 86_400_000)).toBe("12 de março");
    expect(ago(-60_000)).toBe("agora");
  });
});
