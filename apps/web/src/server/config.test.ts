import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("variáveis do servidor", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("CHAT_API_URL", "http://chat-api:3001");
    vi.stubEnv("AGENTS_URL", "http://agents:3002");
    vi.stubEnv("SERVICE_TOKEN", "s".repeat(32));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("aceita o SERVICE_TOKEN com 32 caracteres", async () => {
    expect((await import("./config")).config.SERVICE_TOKEN).toHaveLength(32);
  });

  it("recusa o SERVICE_TOKEN com menos de 32 caracteres, sem mostrar o valor", async () => {
    vi.stubEnv("SERVICE_TOKEN", "s".repeat(31));
    await expect(import("./config")).rejects.toThrow(/^Variáveis de ambiente inválidas ou ausentes: SERVICE_TOKEN$/);
  });
});
