import { AGENT_REQUEST_VALIDITY_MS } from '../src/config/values.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;
type Counts = { nao_lidas: number; mencoes: number };
interface RequestRow {
  id: string;
  message_id: string;
  bot_id: string;
  requester_id: string;
  conversation_id: string;
  state: string;
  refusal_reason: string | null;
  created_at: Date;
  closed_at: Date | null;
}

const entry = (id: string, nome: string): CatalogEntryInput => ({ id, nome, usuario: id, descricao: `${nome}.` });
const ASSISTENTE = entry('assistente', 'Assistente');
const VENDAS = entry('vendas', 'Analista de vendas');
const RELATORIO = entry('relatorio', 'Relatório');
const FORA = entry('fora', 'Fora');
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('Pedido na mensagem (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let bots: { assistente: string; vendas: string; relatorio: string; fora: string };

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    // O `@fora` entra e sai do catálogo: fica "fora do catálogo".
    expect((await t.registerCatalog([ASSISTENTE, VENDAS, RELATORIO, FORA])).status).toBe(204);
    expect((await t.registerCatalog([ASSISTENTE, VENDAS, RELATORIO])).status).toBe(204);
    bots = {
      assistente: await t.connectAgent('assistente'),
      vendas: await t.connectAgent('vendas'),
      relatorio: await t.connectAgent('relatorio', false),
      fora: ((await t.dataSource.query(`SELECT id FROM people WHERE username = 'fora'`)) as { id: string }[])[0]!.id,
    };
  });
  afterEach(() => t.close());

  const channel = async (person: Person, nome: string, tipo: 'publico' | 'privado') =>
    (await as(t, person.sid).post('/v1/conversas/canais', { nome, tipo })).body.id as string;
  const send = (person: Person, conversa: string, texto: string, envio_id?: string) =>
    as(t, person.sid).post(`/v1/conversas/${conversa}/mensagens`, { texto, ...(envio_id ? { envio_id } : {}) });
  const history = async (person: Person, conversa: string) =>
    (await as(t, person.sid).get(`/v1/conversas/${conversa}/mensagens`)).body.mensagens as { id: string; mencoes: unknown[] }[];
  const requests = (where = 'true', params: unknown[] = []) =>
    t.dataSource.query(`SELECT * FROM agent_requests WHERE ${where} ORDER BY created_at, id`, params) as Promise<RequestRow[]>;
  const counts = async (person: Person): Promise<Record<string, Counts>> => {
    const body = (await as(t, person.sid).get('/v1/conversas')).body;
    const all = [...body.canais_publicos, ...body.canais_privados, ...body.diretas] as (Counts & { id: string })[];
    return Object.fromEntries(all.map((c) => [c.id, { nao_lidas: c.nao_lidas, mencoes: c.mencoes }]));
  };
  const refuse = (person: Person | undefined, id: string, body: unknown = { motivo: 'nao_recebido' }) =>
    as(t, person?.sid).post(`/v1/pedidos/${id}/recusa`, body);
  /** Um pedido aberto de Ana ao Assistente, num canal público. */
  const openRequest = async () => {
    const id = await channel(ana, 'geral', 'publico');
    const res = await send(ana, id, '@assistente, oi');
    return res.body.pedidos[0].id as string;
  };
  const listen = async (person: Person) => {
    const conn = await t.connect({ cookie: person.sid });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  const eventsOf = (conn: ClientConnection, tipo: string) => conn.events.filter((e) => e.tipo === tipo);
  const pgCode = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'ok';
    } catch (error) {
      return (error as { code?: string }).code;
    }
  };

  describe('no envio', () => {
    it('bot conectado ganha menção e pedido, sem contador nem notificação', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const res = await send(ana, id, '@assistente, oi');
      expect(res.status).toBe(201);
      expect(res.body.mencoes).toEqual([{ id: bots.assistente, usuario: 'assistente', bot: true }]);
      const [request, ...rest] = await requests();
      expect(rest).toEqual([]);
      expect(request).toMatchObject({
        message_id: res.body.id,
        bot_id: bots.assistente,
        requester_id: ana.id,
        conversation_id: id,
        state: 'aberto',
        refusal_reason: null,
        closed_at: null,
      });
      expect(request!.created_at.toISOString()).toBe(res.body.criada_em);
      expect(await t.dataSource.query(`SELECT 1 FROM mentions WHERE person_id = $1`, [bots.assistente])).toHaveLength(1);
      expect(await t.dataSource.query(`SELECT 1 FROM conversation_read_states WHERE person_id = $1`, [bots.assistente])).toEqual([]);
      expect(await t.dataSource.query(`SELECT 1 FROM notifications`)).toEqual([]);
      expect((await counts(bia))[id]).toEqual({ nao_lidas: 1, mencoes: 0 });
      expect((await counts(caio))[id]).toEqual({ nao_lidas: 1, mencoes: 0 });
    });

    it('dois bots, dois pedidos', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const res = await send(ana, id, '@assistente e @vendas, oi');
      expect(res.body.mencoes).toEqual([
        { id: bots.assistente, usuario: 'assistente', bot: true },
        { id: bots.vendas, usuario: 'vendas', bot: true },
      ]);
      expect(res.body.pedidos.map((p: { agente: { usuario: string } }) => p.agente.usuario)).toEqual(['assistente', 'vendas']);
      const stored = await requests();
      expect(stored.map((r) => r.bot_id).sort()).toEqual([bots.assistente, bots.vendas].sort());
      expect(stored.every((r) => r.message_id === res.body.id && r.state === 'aberto')).toBe(true);
    });

    it('bot desconectado fica texto e volta em agentes_desconectados', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const res = await send(ana, id, '@relatorio, oi');
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ mencoes: [], pedidos: [], agentes_desconectados: [{ id: bots.relatorio, nome: 'Relatório', usuario: 'relatorio' }] });
      expect(await requests()).toEqual([]);
      expect(await t.dataSource.query(`SELECT 1 FROM mentions`)).toEqual([]);
    });

    it('bot fora do catálogo fica texto sem aviso', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const res = await send(ana, id, '@fora, oi');
      expect(res.body).toMatchObject({ mencoes: [], pedidos: [], agentes_desconectados: [] });
      expect(await requests()).toEqual([]);
    });

    it('menção a bot em canal privado e conversa direta', async () => {
      const privado = await channel(ana, 'fechado', 'privado');
      const direta = (await as(t, ana.sid).post('/v1/conversas/diretas', { membro_id: bia.id })).body.id as string;
      for (const conversa of [privado, direta]) {
        const res = await send(ana, conversa, 'oi @assistente');
        expect(res.status).toBe(201);
        expect(res.body.mencoes).toEqual([{ id: bots.assistente, usuario: 'assistente', bot: true }]);
        expect(res.body.pedidos).toHaveLength(1);
        expect(await requests('conversation_id = $1', [conversa])).toHaveLength(1);
      }
      expect(await t.dataSource.query(`SELECT 1 FROM conversation_participants WHERE person_id = $1`, [bots.assistente])).toEqual([]);
    });

    it('edição não cria pedido nem tira a menção do bot', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const sent = (await send(ana, id, '@assistente, oi')).body;
      const edited = await as(t, ana.sid).patch(`/v1/conversas/${id}/mensagens/${sent.id}`, { texto: 'oi @vendas e @bia' });
      expect(edited.status).toBe(200);
      expect(edited.body.pedidos).toBeUndefined();
      expect(edited.body.mencoes).toEqual(
        expect.arrayContaining([{ id: bots.assistente, usuario: 'assistente', bot: true }, { id: bia.id, usuario: 'bia' }]),
      );
      expect(edited.body.mencoes).toHaveLength(2);
      const stored = await requests();
      expect(stored.map((r) => [r.bot_id, r.state])).toEqual([[bots.assistente, 'aberto']]);
      expect((await counts(bia))[id]).toEqual({ nao_lidas: 1, mencoes: 1 });
    });

    it('mensagem antiga com agente desconectado não gera pedido', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const sent = (await send(ana, id, '@assistente, oi')).body;
      await t.connectAgent('assistente', false);
      const [message] = await history(bia, id);
      expect(message).toMatchObject({ id: sent.id, mencoes: [{ id: bots.assistente, usuario: 'assistente', bot: true }] });
      expect((await requests()).map((r) => r.state)).toEqual(['aberto']);
    });
  });

  describe('resposta do envio', () => {
    it('o envio devolve pedidos e agentes_desconectados', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const res = await send(ana, id, '@relatorio @assistente @relatorio');
      expect(res.status).toBe(201);
      expect(res.body.pedidos).toEqual([
        { id: expect.stringMatching(UUID_V7), agente: { id: bots.assistente, nome: 'Assistente', usuario: 'assistente', catalogo_id: 'assistente' } },
      ]);
      expect(res.body.agentes_desconectados).toEqual([{ id: bots.relatorio, nome: 'Relatório', usuario: 'relatorio' }]);
      expect((await requests()).map((r) => r.id)).toEqual([res.body.pedidos[0].id]);
    });

    it('o reenvio devolve os pedidos ainda abertos, sem criar outro', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const envio = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
      const first = await send(ana, id, '@relatorio @vendas @assistente', envio);
      const again = await send(ana, id, '@relatorio @vendas @assistente', envio);
      expect(again.status).toBe(201);
      expect(again.body).toMatchObject({ id: first.body.id, agentes_desconectados: [] });
      expect(again.body.pedidos).toEqual(first.body.pedidos);
      expect(again.body.pedidos).toHaveLength(2);
      expect(again.body.mencoes).toEqual(expect.arrayContaining(first.body.mencoes));
      expect(await requests()).toHaveLength(2);
    });

    it('o reenvio não devolve o pedido já encerrado nem o vencido', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const envio = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
      const first = await send(ana, id, '@vendas @assistente', envio);
      const [vendas, assistente] = first.body.pedidos as { id: string }[];
      expect((await refuse(ana, vendas!.id)).status).toBe(204);
      expect((await send(ana, id, '@vendas @assistente', envio)).body.pedidos.map((p: { id: string }) => p.id)).toEqual([assistente!.id]);

      t.clock.advance(new Date(first.body.criada_em).getTime() + AGENT_REQUEST_VALIDITY_MS - t.clock.now());
      expect((await send(ana, id, '@vendas @assistente', envio)).body.pedidos).toEqual([]);
    });

    it('mencoes traz o bot no envio, no histórico e no evento', async () => {
      const id = await channel(ana, 'geral', 'publico');
      const biaConn = await listen(bia);
      const res = await send(ana, id, '@assistente e @bia');
      const expected = [
        { id: bots.assistente, usuario: 'assistente', bot: true },
        { id: bia.id, usuario: 'bia' },
      ];
      expect(res.body.mencoes).toEqual(expected);
      await biaConn.waitFor(() => eventsOf(biaConn, 'mensagem_criada').length === 1);
      const { mensagem } = eventsOf(biaConn, 'mensagem_criada')[0]!.dados as { mensagem: Record<string, unknown> };
      expect(mensagem.mencoes).toEqual(expected);
      // O evento leva só a mensagem: os pedidos são de quem enviou.
      expect(mensagem.pedidos).toBeUndefined();
      expect(mensagem.agentes_desconectados).toBeUndefined();
      const [stored] = await history(caio, id);
      expect(stored!.mencoes).toEqual(expect.arrayContaining(expected));
      expect(stored!.mencoes).toHaveLength(2);
    });
  });

  describe('recusa', () => {
    it('recusa fecha o pedido com o motivo', async () => {
      for (const motivo of ['nao_recebido', 'limite']) {
        const id = await openRequest();
        const res = await refuse(ana, id, { motivo });
        expect(res.status).toBe(204);
        expect(res.body).toEqual({});
        const [row] = await requests('id = $1', [id]);
        expect(row).toMatchObject({ state: 'recusado', refusal_reason: motivo });
        expect(row!.closed_at!.getTime()).toBe(t.clock.now());
        await t.dataSource.query('DELETE FROM conversations');
      }
    });

    it('recusa repetida e simultânea: só a primeira vale', async () => {
      const id = await openRequest();
      expect((await refuse(ana, id)).status).toBe(204);
      const [before] = await requests('id = $1', [id]);
      const again = await refuse(ana, id, { motivo: 'limite' });
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe('pedido_encerrado');
      expect(await requests('id = $1', [id])).toEqual([before]);

      await t.dataSource.query('DELETE FROM conversations');
      const other = await openRequest();
      const results = await Promise.all([refuse(ana, other), refuse(ana, other, { motivo: 'limite' })]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([204, 409]);
      const winner = results.findIndex((r) => r.status === 204);
      expect((await requests('id = $1', [other]))[0]!.refusal_reason).toBe(winner === 0 ? 'nao_recebido' : 'limite');
    });

    it('recusa de pedido alheio, inexistente ou com id inválido', async () => {
      const id = await openRequest();
      for (const [person, target] of [
        [bia, id],
        [ana, '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'],
        [ana, 'nao-e-uuid'],
      ] as const) {
        const res = await refuse(person, target);
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('pedido_inexistente');
      }
      // Id em maiúsculas é o mesmo pedido.
      expect((await refuse(ana, id.toUpperCase())).status).toBe(204);
    });

    it('recusa com corpo inválido', async () => {
      const id = await openRequest();
      for (const body of [{ motivo: 'outro' }, {}, { motivo: 'limite', extra: 1 }, { motivo: null }]) {
        const res = await refuse(ana, id, body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('dados_invalidos');
      }
      const anonymous = await refuse(undefined, id);
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.error.code).toBe('sessao_invalida');
      expect((await requests('id = $1', [id]))[0]!.state).toBe('aberto');
    });

    it('pedido vencido expira na recusa (relógio injetado)', async () => {
      const id = await openRequest();
      const createdAt = (await requests('id = $1', [id]))[0]!.created_at.getTime();
      // Um segundo antes da validade, a recusa ainda vale.
      t.clock.advance(createdAt + AGENT_REQUEST_VALIDITY_MS - 1000 - t.clock.now());
      expect((await refuse(ana, id)).status).toBe(204);

      await t.dataSource.query('DELETE FROM conversations');
      const late = await openRequest();
      const lateCreated = (await requests('id = $1', [late]))[0]!.created_at.getTime();
      t.clock.advance(lateCreated + AGENT_REQUEST_VALIDITY_MS - t.clock.now());
      const res = await refuse(ana, late);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('pedido_encerrado');
      const [row] = await requests('id = $1', [late]);
      expect(row).toMatchObject({ state: 'expirado', refusal_reason: null });
      expect(row!.closed_at!.getTime()).toBe(t.clock.now());
      // De novo: continua encerrado, sem mudar o fechamento.
      t.clock.advance(1000);
      expect((await refuse(ana, late)).status).toBe(409);
      expect((await requests('id = $1', [late]))[0]!.closed_at).toEqual(row!.closed_at);
    });

    it('o banco recusa pedido repetido e estado incoerente', async () => {
      const id = await openRequest();
      const [row] = await requests('id = $1', [id]);
      const insert = (values: { id?: string; state?: string; reason?: string | null; closedAt?: Date | null; bot?: string }) =>
        t.dataSource.query(
          `INSERT INTO agent_requests (id, message_id, bot_id, requester_id, conversation_id, state, refusal_reason, closed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            values.id ?? '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
            row!.message_id,
            values.bot ?? bots.vendas,
            ana.id,
            row!.conversation_id,
            values.state ?? 'aberto',
            values.reason ?? null,
            values.closedAt ?? null,
          ],
        );
      expect(await pgCode(insert({ bot: bots.assistente }))).toBe('23505');
      const now = new Date();
      expect(await pgCode(insert({ state: 'recusado', closedAt: now }))).toBe('23514');
      expect(await pgCode(insert({ state: 'recusado', reason: 'outro', closedAt: now }))).toBe('23514');
      expect(await pgCode(insert({ state: 'falhou', reason: 'limite', closedAt: now }))).toBe('23514');
      expect(await pgCode(insert({ state: 'aberto', closedAt: now }))).toBe('23514');
      expect(await pgCode(insert({ state: 'respondido' }))).toBe('23514');
      expect(await pgCode(insert({ state: 'outro', closedAt: now }))).toBe('23514');
      expect(await pgCode(insert({ state: 'recusado', reason: 'limite', closedAt: now }))).toBe('ok');
    });
  });
});
