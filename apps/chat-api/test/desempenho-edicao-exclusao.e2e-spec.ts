import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

/** A carga da F1-04 (spec da F1-04, "Decisões de teste"): 15 membros conectados numa conversa, 10 pedidos por segundo por 10 s. */
const MEMBERS = 15;
const PER_SECOND = 10;
const SECONDS = 10;
const TOTAL = PER_SECOND * SECONDS;
const P95_CEILING_MS = 1000;

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Desempenho de editar e apagar (e2e Socket.IO)', () => {
  let t: TestApp;
  let people: Person[];
  let clients: ClientConnection[];
  let geral: string;

  beforeEach(async () => {
    t = await createTestApp();
    people = [];
    for (let i = 0; i < MEMBERS; i++) people.push(await signUp(t, `membro${i}@empresa.com`, `Membro ${i}`, `10.0.1.${i + 1}`));
    geral = (await as(t, people[0]!.sid).post('/v1/conversas/canais', { nome: 'geral', tipo: 'publico' })).body.id as string;
    clients = [];
    for (const person of people) clients.push(await t.connect({ cookie: person.sid }));
    await Promise.all(clients.map((c) => c.waitFor(() => c.ready.length === 1)));
  });
  afterEach(() => t.close());

  /** As mensagens da autora, uma por pedido medido, já entregues a todos: nenhum contador de leitura avançou. */
  async function seed() {
    const ids: string[] = [];
    for (let i = 0; i < TOTAL; i++) {
      const res = await as(t, people[0]!.sid).post(`/v1/conversas/${geral}/mensagens`, { texto: `mensagem ${i}` });
      expect(res.status).toBe(201);
      ids.push(res.body.id as string);
    }
    await Promise.all(clients.map((c) => c.waitFor(() => c.events.filter((e) => e.tipo === 'mensagem_criada').length === TOTAL, 15_000)));
    return ids;
  }

  /** Dispara um pedido a cada 100 ms e mede, em cada conexão, do pedido ao evento da mensagem. */
  async function measure(
    ids: string[],
    tipo: 'mensagem_editada' | 'mensagem_apagada',
    request: (id: string, index: number) => PromiseLike<{ status: number }>,
  ) {
    const sentAt = new Map<string, number>();
    const latencies: number[] = [];
    const seen = new Set<string>();
    clients.forEach((c, member) => {
      c.socket.on('evento', (event: { tipo: string; dados: { mensagem_id?: string; mensagem?: { id: string } } }) => {
        if (event.tipo !== tipo) return;
        const id = event.dados.mensagem?.id ?? event.dados.mensagem_id!;
        seen.add(`${member}:${id}`);
        latencies.push(performance.now() - sentAt.get(id)!);
      });
    });
    const started = performance.now();
    const statuses = await Promise.all(
      ids.map(async (id, i) => {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, (i * 1000) / PER_SECOND - (performance.now() - started))));
        sentAt.set(id, performance.now());
        return (await request(id, i)).status;
      }),
    );
    expect(statuses).toEqual(ids.map(() => 200));
    await clients[0]!.waitFor(() => seen.size === ids.length * MEMBERS, 15_000);
    expect(latencies).toHaveLength(ids.length * MEMBERS);
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]!;
    console.info(`${tipo}: ${latencies.length} entregas, p95 ${p95.toFixed(0)} ms, máximo ${latencies.at(-1)!.toFixed(0)} ms`);
    return p95;
  }

  it('entrega a edição aos 15 membros com p95 ≤ 1 s, a 10 edições por segundo por 10 s', async () => {
    const ids = await seed();
    // Cada edição acrescenta uma menção a outra pessoa: o caminho que também acerta o contador e publica a contagem.
    const p95 = await measure(ids, 'mensagem_editada', (id, i) =>
      as(t, people[0]!.sid).patch(`/v1/conversas/${geral}/mensagens/${id}`, { texto: `editada ${i} @membro${1 + (i % (MEMBERS - 1))}` }),
    );
    expect(p95).toBeLessThanOrEqual(P95_CEILING_MS);
  }, 90_000);

  it('entrega a exclusão aos 15 membros com p95 ≤ 1 s, a 10 exclusões por segundo por 10 s', async () => {
    const ids = await seed();
    // Ninguém leu: cada exclusão desconta o contador dos outros 14 e publica a contagem de cada um.
    const p95 = await measure(ids, 'mensagem_apagada', (id) => as(t, people[0]!.sid).delete(`/v1/conversas/${geral}/mensagens/${id}`));
    expect(p95).toBeLessThanOrEqual(P95_CEILING_MS);
  }, 90_000);
});
