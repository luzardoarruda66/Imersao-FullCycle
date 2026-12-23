import { PersonEntity } from '../src/database/entities/person.entity.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

/** A carga das metas de tempo real (spec da F1-08, "Decisões de teste"): 15 membros, 10 agentes, 10 pedidos por segundo por 10 s. */
const MEMBERS = 15;
const AGENTS = 10;
const PER_SECOND = 10;
const TOTAL = 100;
const P95_CEILING_MS = 1000;

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Desempenho da conexão dos agentes (e2e Socket.IO)', () => {
  let t: TestApp;
  let people: Person[];
  let clients: ClientConnection[];
  let agentIds: string[];

  beforeEach(async () => {
    t = await createTestApp();
    people = [];
    for (let i = 0; i < MEMBERS; i++) people.push(await signUp(t, `membro${i}@empresa.com`, `Membro ${i}`, `10.0.1.${i + 1}`));
    await t.dataSource.getRepository(PersonEntity).update({ id: people[0]!.id }, { isAdmin: true });
    const catalog = Array.from({ length: AGENTS }, (_, i) => ({ id: `agente${i}`, nome: `Agente ${i}`, usuario: `agente${i}`, descricao: 'Agente.' }));
    expect((await t.registerCatalog(catalog)).status).toBe(204);
    const rows = (await t.dataSource.query(`SELECT id FROM people WHERE type = 'bot' ORDER BY agent_id`)) as { id: string }[];
    agentIds = rows.map((row) => row.id);
    clients = [];
    for (const person of people) clients.push(await t.connect({ cookie: person.sid }));
    await Promise.all(clients.map((c) => c.waitFor(() => c.ready.length === 1)));
  });
  afterEach(() => t.close());

  it('entrega agente_atualizado aos 15 membros com p95 ≤ 1 s', async () => {
    // Cada agente alterna uma vez por segundo, então o estado novo identifica o pedido enquanto a entrega leva menos de 2 s.
    // A latência conta do envio do pedido, um limite mais duro que contar da resposta.
    const sentAt = new Map<string, number>();
    const latencies: number[] = [];
    for (const c of clients) {
      c.socket.on('evento', (event: { tipo: string; dados: { id: string; conectado: boolean } }) => {
        if (event.tipo === 'agente_atualizado') latencies.push(performance.now() - sentAt.get(`${event.dados.id}:${event.dados.conectado}`)!);
      });
    }
    const admin = as(t, people[0]!.sid);
    const started = performance.now();
    const statuses = await Promise.all(
      Array.from({ length: TOTAL }, async (_, i) => {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, (i * 1000) / PER_SECOND - (performance.now() - started))));
        const id = agentIds[i % AGENTS]!;
        const conectado = Math.floor(i / AGENTS) % 2 === 0;
        sentAt.set(`${id}:${conectado}`, performance.now());
        return (await admin.put(`/v1/agentes/${id}/conexao`, { conectado })).status;
      }),
    );
    expect(statuses.every((status) => status === 200)).toBe(true);
    await clients[0]!.waitFor(() => latencies.length === TOTAL * MEMBERS, 15_000);
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]!;
    console.info(`agente_atualizado: ${latencies.length} entregas, p95 ${p95.toFixed(0)} ms, máximo ${latencies.at(-1)!.toFixed(0)} ms`);
    expect(p95).toBeLessThanOrEqual(P95_CEILING_MS);
  }, 90_000);
});
