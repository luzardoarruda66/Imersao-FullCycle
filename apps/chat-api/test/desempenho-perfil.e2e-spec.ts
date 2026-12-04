import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

/** A carga das metas de tempo real (spec da F1-07, "Decisões de teste"): 15 membros conectados, 10 pedidos por segundo por 10 s. */
const MEMBERS = 15;
const PER_SECOND = 10;
const TOTAL = 100;
const P95_CEILING_MS = 1000;

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Desempenho de salvar o Perfil (e2e Socket.IO)', () => {
  let t: TestApp;
  let people: Person[];
  let clients: ClientConnection[];

  beforeEach(async () => {
    t = await createTestApp();
    people = [];
    for (let i = 0; i < MEMBERS; i++) people.push(await signUp(t, `membro${i}@empresa.com`, `Membro ${i}`, `10.0.1.${i + 1}`));
    clients = [];
    for (const person of people) clients.push(await t.connect({ cookie: person.sid }));
    await Promise.all(clients.map((c) => c.waitFor(() => c.ready.length === 1)));
  });
  afterEach(() => t.close());

  it('entrega o Perfil salvo aos 15 membros com p95 ≤ 1 s, a 10 gravações por segundo por 10 s', async () => {
    const sentAt = new Map<string, number>();
    const latencies: number[] = [];
    for (const c of clients) {
      c.socket.on('evento', (event: { tipo: string; dados: { status?: string } }) => {
        if (event.tipo === 'perfil_atualizado') latencies.push(performance.now() - sentAt.get(event.dados.status!)!);
      });
    }
    const started = performance.now();
    const statuses = await Promise.all(
      Array.from({ length: TOTAL }, async (_, i) => {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, (i * 1000) / PER_SECOND - (performance.now() - started))));
        const status = `status ${i}`;
        sentAt.set(status, performance.now());
        return (await as(t, people[i % MEMBERS]!.sid).put('/v1/eu/perfil', { nome: `Membro ${i % MEMBERS}`, status })).status;
      }),
    );
    expect(statuses.every((status) => status === 200)).toBe(true);
    await clients[0]!.waitFor(() => latencies.length === TOTAL * MEMBERS, 15_000);
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]!;
    console.info(`perfil_atualizado: ${latencies.length} entregas, p95 ${p95.toFixed(0)} ms, máximo ${latencies.at(-1)!.toFixed(0)} ms`);
    expect(p95).toBeLessThanOrEqual(P95_CEILING_MS);
  }, 90_000);
});
