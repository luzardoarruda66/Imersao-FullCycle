import { AGENT_REQUEST_VALIDITY_MS, MESSAGE_TEXT_MAX } from '../src/config/values.js';
import { PersonEntity } from '../src/database/entities/person.entity.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;
type Counts = { nao_lidas: number; mencoes: number };

const entry = (id: string, nome: string): CatalogEntryInput => ({ id, nome, usuario: id, descricao: `${nome}.` });
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ABSENT_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('Resposta do bot ao pedido (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let assistente: string;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    expect((await t.registerCatalog([entry('assistente', 'Assistente')])).status).toBe(204);
    assistente = await t.connectAgent('assistente');
  });
  afterEach(() => t.close());

  const channel = async (person: Person, nome: string) =>
    (await as(t, person.sid).post('/v1/conversas/canais', { nome, tipo: 'publico' })).body.id as string;
  const send = (person: Person, conversa: string, texto: string, extra: Record<string, unknown> = {}) =>
    as(t, person.sid).post(`/v1/conversas/${conversa}/mensagens`, { texto, ...extra });
  /** Um pedido aberto de Ana ao Assistente, na conversa dada ou num canal público novo. */
  let channels = 0;
  const openRequest = async (conversa?: string) => {
    const id = conversa ?? (await channel(ana, `canal-${++channels}`));
    const res = await send(ana, id, '@assistente, oi');
    expect(res.status).toBe(201);
    return { conversa: id, pedido: res.body.pedidos[0].id as string, mensagem: res.body.id as string };
  };
  const counts = async (person: Person): Promise<Record<string, Counts>> => {
    const body = (await as(t, person.sid).get('/v1/conversas')).body;
    const all = [...body.canais_publicos, ...body.canais_privados, ...body.diretas] as (Counts & { id: string })[];
    return Object.fromEntries(all.map((c) => [c.id, { nao_lidas: c.nao_lidas, mencoes: c.mencoes }]));
  };
  const requestRow = async (id: string) =>
    ((await t.dataSource.query(`SELECT state, closed_at FROM agent_requests WHERE id = $1`, [id])) as { state: string; closed_at: Date | null }[])[0]!;
  const botMessages = () => t.dataSource.query(`SELECT id FROM messages WHERE author_id = $1`, [assistente]) as Promise<{ id: string }[]>;
  const listen = async (person: Person) => {
    const conn = await t.connect({ cookie: person.sid });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  const createdFor = (conn: ClientConnection, messageId: string) =>
    conn.events.filter((e) => e.tipo === 'mensagem_criada' && e.dados.mensagem.id === messageId);
  const pgCode = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'ok';
    } catch (error) {
      return (error as { code?: string }).code;
    }
  };

  it('a resposta grava a mensagem do bot citando o pedido e soma não lidas', async () => {
    const conns = { ana: await listen(ana), bia: await listen(bia), caio: await listen(caio) };
    const { conversa, pedido, mensagem } = await openRequest();
    const res = await t.botReply(pedido, { texto: '  Olá  ', desfecho: 'respondido' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(UUID_V7),
      conversa_id: conversa,
      autor: { id: assistente, nome: 'Assistente', usuario: 'assistente', emoji: null, bot: true },
      texto: 'Olá',
      criada_em: expect.any(String),
      mencoes: [],
      citacao: { id: mensagem, autor: { id: ana.id, nome: 'Ana', usuario: 'ana', emoji: null }, trecho: '@assistente, oi', apagada: false },
      editada_em: null,
      apagada: false,
    });
    const row = await requestRow(pedido);
    expect(row.state).toBe('respondido');
    expect(row.closed_at!.getTime()).toBe(t.clock.now());

    const expected = { ana: 1, bia: 2, caio: 2 };
    for (const [name, conn] of Object.entries(conns) as [keyof typeof expected, ClientConnection][]) {
      await conn.waitFor(() => createdFor(conn, res.body.id).length === 1);
      const [event] = createdFor(conn, res.body.id);
      expect(event!.dados).toEqual({ conversa_id: conversa, mensagem: res.body, contagens: { nao_lidas: expected[name], mencoes: 0 } });
    }
    expect((await counts(ana))[conversa]).toEqual({ nao_lidas: 1, mencoes: 0 });
    expect((await counts(bia))[conversa]).toEqual({ nao_lidas: 2, mencoes: 0 });
    expect(await t.dataSource.query(`SELECT 1 FROM mentions WHERE message_id = $1`, [res.body.id])).toEqual([]);
    expect(await t.dataSource.query(`SELECT 1 FROM notifications`)).toEqual([]);
    expect(await t.dataSource.query(`SELECT 1 FROM conversation_read_states WHERE person_id = $1`, [assistente])).toEqual([]);
    const history = (await as(t, caio.sid).get(`/v1/conversas/${conversa}/mensagens`)).body.mensagens as { id: string }[];
    expect(history.find((m) => m.id === res.body.id)).toEqual(res.body);
    expect(await t.dataSource.query(`SELECT type, message_id FROM bot_actions WHERE agent_request_id = $1`, [pedido])).toEqual([
      { type: 'resposta', message_id: res.body.id },
    ]);
  });

  it('o desfecho falhou fecha como falhou', async () => {
    const { pedido } = await openRequest();
    const res = await t.botReply(pedido, { texto: 'Não consegui atender.', desfecho: 'falhou' });
    expect(res.status).toBe(201);
    expect(res.body.autor.bot).toBe(true);
    expect((await requestRow(pedido)).state).toBe('falhou');
  });

  it('na conversa direta não há notificação', async () => {
    const direta = (await as(t, ana.sid).post('/v1/conversas/diretas', { membro_id: bia.id })).body.id as string;
    const { pedido } = await openRequest(direta);
    const before = await t.dataSource.query(`SELECT id FROM notifications ORDER BY id`);
    const biaConn = await listen(bia);
    const res = await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' });
    expect(res.status).toBe(201);
    await biaConn.waitFor(() => createdFor(biaConn, res.body.id).length === 1);
    expect(await t.dataSource.query(`SELECT id FROM notifications ORDER BY id`)).toEqual(before);
    expect(biaConn.events.filter((e) => e.tipo === 'notificacao_criada')).toEqual([]);
    expect((await counts(ana))[direta]).toEqual({ nao_lidas: 1, mencoes: 0 });
    expect((await counts(bia))[direta]).toEqual({ nao_lidas: 2, mencoes: 0 });
  });

  it('resposta repetida e simultânea devolve a mesma mensagem', async () => {
    const { pedido } = await openRequest();
    const first = await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' });
    const biaConn = await listen(bia);
    const again = await t.botReply(pedido, { texto: 'Outro texto', desfecho: 'falhou' });
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect((await requestRow(pedido)).state).toBe('respondido');
    expect(await botMessages()).toHaveLength(1);

    const other = await openRequest();
    const results = await Promise.all([
      t.botReply(other.pedido, { texto: 'Um', desfecho: 'respondido' }),
      t.botReply(other.pedido, { texto: 'Dois', desfecho: 'respondido' }),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[1]!.body).toEqual(results[0]!.body);
    expect(await botMessages()).toHaveLength(2);
    // Um só evento da mensagem do bot, mesmo com duas respostas.
    await biaConn.waitFor(() => createdFor(biaConn, results[0]!.body.id).length === 1);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(createdFor(biaConn, results[0]!.body.id)).toHaveLength(1);
    expect(createdFor(biaConn, first.body.id)).toHaveLength(0);
    expect((await counts(bia))[other.conversa]).toEqual({ nao_lidas: 2, mencoes: 0 });
  });

  it('pedido recusado ou vencido é pedido_encerrado (relógio injetado)', async () => {
    const refused = await openRequest();
    expect((await as(t, ana.sid).post(`/v1/pedidos/${refused.pedido}/recusa`, { motivo: 'limite' })).status).toBe(204);
    const res = await t.botReply(refused.pedido, { texto: 'Olá', desfecho: 'respondido' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('pedido_encerrado');
    expect(await botMessages()).toEqual([]);
    expect(await t.dataSource.query(`SELECT 1 FROM bot_actions`)).toEqual([]);

    const late = await openRequest();
    const createdAt = ((await t.dataSource.query(`SELECT created_at FROM agent_requests WHERE id = $1`, [late.pedido])) as { created_at: Date }[])[0]!.created_at;
    t.clock.advance(createdAt.getTime() + AGENT_REQUEST_VALIDITY_MS - t.clock.now());
    const expired = await t.botReply(late.pedido, { texto: 'Olá', desfecho: 'respondido' });
    expect(expired.status).toBe(409);
    expect(expired.body.error.code).toBe('pedido_encerrado');
    const row = await requestRow(late.pedido);
    expect(row.state).toBe('expirado');
    expect(row.closed_at!.getTime()).toBe(t.clock.now());
    expect(await botMessages()).toEqual([]);
  });

  it('pedido inexistente, id inválido e corpo inválido', async () => {
    const { pedido } = await openRequest();
    for (const target of [ABSENT_ID, 'nao-e-uuid']) {
      const res = await t.botReply(target, { texto: 'Olá', desfecho: 'respondido' });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('pedido_inexistente');
    }
    for (const body of [
      { texto: '   ', desfecho: 'respondido' },
      { texto: 'x'.repeat(MESSAGE_TEXT_MAX + 1), desfecho: 'respondido' },
      { texto: 'Olá', desfecho: 'outro' },
      { texto: 'Olá' },
      { desfecho: 'respondido' },
      { texto: 'Olá', desfecho: 'respondido', extra: 1 },
    ]) {
      const res = await t.botReply(pedido, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('dados_invalidos');
    }
    expect((await requestRow(pedido)).state).toBe('aberto');
    // O texto no limite passa.
    expect((await t.botReply(pedido, { texto: 'x'.repeat(MESSAGE_TEXT_MAX), desfecho: 'respondido' })).status).toBe(201);
  });

  it('sem o token de bot é credencial_invalida', async () => {
    const { pedido } = await openRequest();
    for (const token of [null, 'token-errado']) {
      const res = await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' }, token);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('credencial_invalida');
    }
    // O cookie de sessão não abre a rota de bot.
    const withSession = await as(t, ana.sid).post(`/v1/bot/pedidos/${pedido}/resposta`, { texto: 'Olá', desfecho: 'respondido' });
    expect(withSession.status).toBe(401);
    expect(withSession.body.error.code).toBe('credencial_invalida');
    expect((await requestRow(pedido)).state).toBe('aberto');
  });

  it('ninguém edita nem apaga a mensagem do bot', async () => {
    await t.dataSource.getRepository(PersonEntity).update({ id: caio.id }, { isAdmin: true });
    const { conversa, pedido } = await openRequest();
    const reply = (await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' })).body;
    for (const person of [ana, bia, caio]) {
      const edited = await as(t, person.sid).patch(`/v1/conversas/${conversa}/mensagens/${reply.id}`, { texto: 'mudou' });
      expect(edited.status).toBe(403);
      expect(edited.body.error.code).toBe('mensagem_de_outra_pessoa');
      const removed = await as(t, person.sid).delete(`/v1/conversas/${conversa}/mensagens/${reply.id}`);
      expect(removed.status).toBe(403);
      expect(removed.body.error.code).toBe('mensagem_de_outra_pessoa');
    }
  });

  it('a citação da mensagem do bot traz a marca', async () => {
    const { conversa, pedido } = await openRequest();
    const reply = (await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' })).body;
    const quoted = await send(bia, conversa, 'Obrigada', { citacao_id: reply.id });
    expect(quoted.status).toBe(201);
    expect(quoted.body.citacao).toEqual({
      id: reply.id,
      autor: { id: assistente, nome: 'Assistente', usuario: 'assistente', emoji: null, bot: true },
      trecho: 'Olá',
      apagada: false,
    });
    const history = (await as(t, ana.sid).get(`/v1/conversas/${conversa}/mensagens`)).body.mensagens as { id: string; citacao: unknown }[];
    expect(history.find((m) => m.id === quoted.body.id)!.citacao).toEqual(quoted.body.citacao);
  });

  it('a resposta a um pedido cuja mensagem foi apagada cita a mensagem como apagada', async () => {
    const { conversa, pedido, mensagem } = await openRequest();
    expect((await as(t, ana.sid).delete(`/v1/conversas/${conversa}/mensagens/${mensagem}`)).status).toBe(200);
    const res = await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' });
    expect(res.status).toBe(201);
    expect(res.body.citacao).toMatchObject({ id: mensagem, trecho: '', apagada: true });
  });

  it('o banco recusa ação repetida e tipo desconhecido', async () => {
    const { pedido } = await openRequest();
    const reply = (await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' })).body;
    const insert = (id: string, type: string) =>
      t.dataSource.query(`INSERT INTO bot_actions (id, agent_request_id, type, message_id) VALUES ($1, $2, $3, $4)`, [id, pedido, type, reply.id]);
    expect(await pgCode(insert(ABSENT_ID, 'resposta'))).toBe('23505');
    expect(await pgCode(insert(ABSENT_ID, 'outro'))).toBe('23514');
    expect(await pgCode(insert(ABSENT_ID, 'aviso_desconexao'))).toBe('ok');
  });
});
