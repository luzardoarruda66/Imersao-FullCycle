import { AGENT_REQUEST_VALIDITY_MS } from '../src/config/values.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

const entry = (id: string, nome: string): CatalogEntryInput => ({ id, nome, usuario: id, descricao: `${nome}.` });

describe('Indicador do agente: agente_respondendo e agentes_respondendo (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let assistente: string;
  const agente = () => ({ id: assistente, nome: 'Assistente', usuario: 'assistente' });

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    expect((await t.registerCatalog([entry('assistente', 'Assistente'), entry('pesquisador', 'Pesquisador')])).status).toBe(204);
    assistente = await t.connectAgent('assistente');
  });
  afterEach(() => t.close());

  let channels = 0;
  const channel = async (person: Person, tipo: 'publico' | 'privado' = 'publico') =>
    (await as(t, person.sid).post('/v1/conversas/canais', { nome: `canal-${++channels}`, tipo })).body.id as string;
  const send = (person: Person, conversa: string, texto: string) => as(t, person.sid).post(`/v1/conversas/${conversa}/mensagens`, { texto });
  /** Um pedido aberto de Ana ao Assistente, na conversa dada ou num canal público novo. */
  const openRequest = async (conversa?: string, texto = '@assistente, oi') => {
    const id = conversa ?? (await channel(ana));
    const res = await send(ana, id, texto);
    expect(res.status).toBe(201);
    return { conversa: id, pedido: res.body.pedidos[0].id as string, pedidos: res.body.pedidos as { id: string }[] };
  };
  const listen = async (person: Person, lastEvent?: string) => {
    const conn = await t.connect({ cookie: person.sid, lastEvent });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  const responding = (conn: ClientConnection, pedido?: string) =>
    conn.events.filter((e) => e.tipo === 'agente_respondendo' && (pedido === undefined || e.dados.pedido_id === pedido));
  const refuse = (id: string) => as(t, ana.sid).post(`/v1/pedidos/${id}/recusa`, { motivo: 'nao_recebido' });
  const createdAt = async (id: string) =>
    ((await t.dataSource.query(`SELECT created_at FROM agent_requests WHERE id = $1`, [id])) as { created_at: Date }[])[0]!.created_at.getTime();
  const stateOf = async (id: string) =>
    ((await t.dataSource.query(`SELECT state FROM agent_requests WHERE id = $1`, [id])) as { state: string }[])[0]!.state;
  /** Passa da validade do pedido no relógio injetado. */
  const expire = async (id: string) => t.clock.advance((await createdAt(id)) + AGENT_REQUEST_VALIDITY_MS - t.clock.now());
  /** Uma mensagem qualquer de Bia: quando ela chega, o que tinha de chegar antes já chegou. */
  const barrier = async (conversa: string, ...conns: ClientConnection[]) => {
    const res = await send(bia, conversa, 'marco');
    for (const conn of conns) await conn.waitFor(() => conn.events.some((e) => e.tipo === 'mensagem_criada' && e.dados.mensagem.id === res.body.id));
  };
  const read = (person: Person, conversa: string) => as(t, person.sid).get(`/v1/conversas/${conversa}`);

  it('a abertura publica respondendo verdadeiro a todos os participantes, inclusive acima do limite do digitando', async () => {
    for (let i = 4; i <= 16; i++) await t.createPerson({ email: `p${i}@empresa.com`, name: `Pessoa ${i}` });
    const conns = [await listen(ana), await listen(bia), await listen(caio)];
    const { conversa, pedido } = await openRequest();
    for (const conn of conns) {
      await conn.waitFor(() => responding(conn).length === 1);
      expect(responding(conn)[0]!.dados).toEqual({ conversa_id: conversa, pedido_id: pedido, agente: agente(), respondendo: true });
    }
  });

  it('quem pediu recebe em todas as abas e quem não participa do canal privado não recebe', async () => {
    const privado = await channel(ana, 'privado');
    expect((await as(t, ana.sid).post(`/v1/conversas/${privado}/participantes`, { membros_ids: [bia.id] })).status).toBe(200);
    const tabs = [await listen(ana), await listen(ana)];
    const biaConn = await listen(bia);
    const caioConn = await listen(caio);
    const { pedido } = await openRequest(privado);
    for (const conn of [...tabs, biaConn]) {
      await conn.waitFor(() => responding(conn, pedido).length === 1);
      expect(responding(conn, pedido)[0]!.dados.respondendo).toBe(true);
    }
    const publico = await channel(bia);
    await barrier(publico, caioConn);
    expect(responding(caioConn)).toEqual([]);
  });

  it('a recusa publica respondendo falso', async () => {
    const conns = [await listen(ana), await listen(bia)];
    const { conversa, pedido } = await openRequest();
    expect((await refuse(pedido)).status).toBe(204);
    for (const conn of conns) {
      await conn.waitFor(() => responding(conn, pedido).length === 2);
      expect(responding(conn, pedido)[1]!.dados).toEqual({ conversa_id: conversa, pedido_id: pedido, agente: agente(), respondendo: false });
    }
  });

  it('a resposta do bot publica respondendo falso depois da mensagem', async () => {
    const conns = [await listen(ana), await listen(bia)];
    for (const desfecho of ['respondido', 'falhou']) {
      const { conversa, pedido } = await openRequest();
      const res = await t.botReply(pedido, { texto: 'Olá', desfecho });
      expect(res.status).toBe(201);
      for (const conn of conns) {
        await conn.waitFor(() => responding(conn, pedido).length === 2);
        expect(responding(conn, pedido)[1]!.dados).toEqual({ conversa_id: conversa, pedido_id: pedido, agente: agente(), respondendo: false });
        const created = conn.events.findIndex((e) => e.tipo === 'mensagem_criada' && e.dados.mensagem.id === res.body.id);
        expect(created).toBeGreaterThanOrEqual(0);
        expect(created).toBeLessThan(conn.events.indexOf(responding(conn, pedido)[1]!));
      }
    }
  });

  it('a expiração na recusa e na resposta publica respondendo falso', async () => {
    const biaConn = await listen(bia);
    const refused = await openRequest();
    await expire(refused.pedido);
    const late = await refuse(refused.pedido);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('pedido_encerrado');
    expect(await stateOf(refused.pedido)).toBe('expirado');
    await biaConn.waitFor(() => responding(biaConn, refused.pedido).length === 2);
    expect(responding(biaConn, refused.pedido)[1]!.dados).toEqual({ conversa_id: refused.conversa, pedido_id: refused.pedido, agente: agente(), respondendo: false });

    const replied = await openRequest();
    await expire(replied.pedido);
    const reply = await t.botReply(replied.pedido, { texto: 'Olá', desfecho: 'respondido' });
    expect(reply.status).toBe(409);
    expect(reply.body.error.code).toBe('pedido_encerrado');
    expect(await stateOf(replied.pedido)).toBe('expirado');
    await biaConn.waitFor(() => responding(biaConn, replied.pedido).length === 2);
    expect(responding(biaConn, replied.pedido)[1]!.dados.respondendo).toBe(false);
  });

  it('a transição que não fecha nada não publica', async () => {
    const biaConn = await listen(bia);
    const { conversa, pedido } = await openRequest();
    expect((await refuse(pedido)).status).toBe(204);
    await biaConn.waitFor(() => responding(biaConn, pedido).length === 2);
    expect((await refuse(pedido)).status).toBe(409);
    expect((await t.botReply(pedido, { texto: 'Olá', desfecho: 'respondido' })).status).toBe(409);
    expect((await read(bia, conversa)).body.agentes_respondendo).toEqual([]);
    // Vencido e já fechado: a consulta não grava nada, e nada sai.
    await expire(pedido);
    expect((await refuse(pedido)).status).toBe(409);
    await barrier(conversa, biaConn);
    expect(responding(biaConn, pedido)).toHaveLength(2);
  });

  it('não entra na reposição', async () => {
    // O canal entra antes da conexão: o `conversa_visivel` dá a Bia um último evento de onde repor.
    const conversa = await channel(ana);
    const first = await listen(bia);
    const before = first.ready[0]!.ultimo_evento!;
    expect(before).toEqual(expect.any(String));
    await openRequest(conversa);
    await first.waitFor(() => responding(first).length === 1);
    first.close();
    await t.connect({ cookie: bia.sid, lastEvent: before }).then(async (again) => {
      await again.waitFor(() => again.ready.length === 1);
      await again.waitFor(() => again.events.some((e) => e.tipo === 'mensagem_criada' && e.dados.conversa_id === conversa));
      await barrier(conversa, again);
      expect(responding(again)).toEqual([]);
    });
  });

  it('a leitura da conversa traz agentes_respondendo', async () => {
    const pesquisador = await t.connectAgent('pesquisador');
    const vazia = await channel(ana);
    expect((await read(bia, vazia)).body.agentes_respondendo).toEqual([]);

    const { conversa, pedido } = await openRequest();
    expect((await read(bia, conversa)).body).toEqual({
      id: conversa,
      tipo: 'canal_publico',
      nome: expect.any(String),
      agentes_respondendo: [{ pedido_id: pedido, agente: agente() }],
    });
    const second = await openRequest(conversa, '@pesquisador, e você?');
    expect((await read(ana, conversa)).body.agentes_respondendo).toEqual([
      { pedido_id: pedido, agente: agente() },
      { pedido_id: second.pedido, agente: { id: pesquisador, nome: 'Pesquisador', usuario: 'pesquisador' } },
    ]);
    expect((await refuse(pedido)).status).toBe(204);
    expect((await t.botReply(second.pedido, { texto: 'Pronto', desfecho: 'respondido' })).status).toBe(201);
    expect((await read(bia, conversa)).body.agentes_respondendo).toEqual([]);

    const privado = await channel(ana, 'privado');
    await openRequest(privado);
    const alheia = await read(caio, privado);
    expect(alheia.status).toBe(404);
    expect(alheia.body.error.code).toBe('conversa_inexistente');
  });

  it('a leitura grava a expiração e publica respondendo falso', async () => {
    const biaConn = await listen(bia);
    const { conversa, pedido } = await openRequest();
    await expire(pedido);
    const res = await read(bia, conversa);
    expect(res.status).toBe(200);
    expect(res.body.agentes_respondendo).toEqual([]);
    expect(await stateOf(pedido)).toBe('expirado');
    await biaConn.waitFor(() => responding(biaConn, pedido).length === 2);
    expect(responding(biaConn, pedido)[1]!.dados).toEqual({ conversa_id: conversa, pedido_id: pedido, agente: agente(), respondendo: false });
  });
});
