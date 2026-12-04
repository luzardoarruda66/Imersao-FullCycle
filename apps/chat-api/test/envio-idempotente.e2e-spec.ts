import { v7 as uuidv7 } from 'uuid';
import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Reenvio da mesma mensagem (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let geral: string;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    geral = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'geral', tipo: 'publico' })).body.id;
  });
  afterEach(() => t.close());

  const send = (person: Person, body: Record<string, unknown>, conversa = geral) =>
    as(t, person.sid).post(`/v1/conversas/${conversa}/mensagens`, body);
  const history = async () => (await as(t, ana.sid).get(`/v1/conversas/${geral}/mensagens`)).body.mensagens as unknown[];
  const counts = async (person: Person) => {
    const body = (await as(t, person.sid).get('/v1/conversas')).body;
    const c = [...body.canais_publicos, ...body.canais_privados, ...body.diretas].find((x: { id: string }) => x.id === geral);
    return { nao_lidas: c.nao_lidas as number, mencoes: c.mencoes as number };
  };
  const listen = async (person: Person) => {
    const conn = await t.connect({ cookie: person.sid });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  const eventsOf = (conn: ClientConnection, tipo: string) => conn.events.filter((e) => e.tipo === tipo);
  const quiet = () => new Promise((resolve) => setTimeout(resolve, 250));

  it('repetir devolve a mensagem gravada com o mesmo status, sem nova menção, contador nem evento', async () => {
    const conn = await listen(bia);
    const envio_id = uuidv7();
    const first = await send(ana, { texto: 'oi @bia', envio_id });
    await conn.waitFor(() => eventsOf(conn, 'mensagem_criada').length === 1);
    const again = await send(ana, { texto: 'oi @bia', envio_id });
    await quiet();
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.body).toEqual(first.body);
    expect(await history()).toHaveLength(1);
    expect(await counts(bia)).toEqual({ nao_lidas: 1, mencoes: 1 });
    expect(eventsOf(conn, 'mensagem_criada')).toHaveLength(1);
  });

  it('envios repetidos em paralelo gravam uma mensagem só, contam uma vez e publicam uma vez', async () => {
    const conn = await listen(bia);
    const envio_id = uuidv7();
    const answers = await Promise.all(Array.from({ length: 6 }, () => send(ana, { texto: 'oi @bia', envio_id })));
    await conn.waitFor(() => eventsOf(conn, 'mensagem_criada').length >= 1);
    await quiet();
    expect(answers.map((a) => a.status)).toEqual(Array(6).fill(201));
    expect(new Set(answers.map((a) => a.body.id)).size).toBe(1);
    expect(await history()).toHaveLength(1);
    expect(await counts(bia)).toEqual({ nao_lidas: 1, mencoes: 1 });
    expect(eventsOf(conn, 'mensagem_criada')).toHaveLength(1);
  });

  it('o reenvio devolve a mensagem gravada mesmo que a citada tenha sido apagada depois', async () => {
    const quoted = (await send(bia, { texto: 'citada' })).body;
    const envio_id = uuidv7();
    const first = await send(ana, { texto: 'resposta', citacao_id: quoted.id, envio_id });
    await as(t, bia.sid).delete(`/v1/conversas/${geral}/mensagens/${quoted.id}`);
    const again = await send(ana, { texto: 'resposta', citacao_id: quoted.id, envio_id });
    expect(again.status).toBe(201);
    expect(again.body).toMatchObject({ id: first.body.id, citacao: { apagada: true, trecho: '' } });
  });

  it('o identificador vale por autor: outra pessoa pode usar o mesmo', async () => {
    const envio_id = uuidv7();
    const mine = await send(ana, { texto: 'da Ana', envio_id });
    const theirs = await send(bia, { texto: 'da Bia', envio_id });
    expect(theirs.body.id).not.toBe(mine.body.id);
    expect(await history()).toHaveLength(2);
  });

  it('recusa o identificador já usado em outra conversa, sem devolver a mensagem dela', async () => {
    const other = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'outro', tipo: 'publico' })).body.id;
    const envio_id = uuidv7();
    await send(ana, { texto: 'no geral', envio_id });
    const res = await send(ana, { texto: 'no outro', envio_id }, other);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('dados_invalidos');
  });

  it('sem identificador, cada envio é uma mensagem; identificador que não é UUID é recusado', async () => {
    await send(ana, { texto: 'oi' });
    await send(ana, { texto: 'oi' });
    expect(await history()).toHaveLength(2);
    const res = await send(ana, { texto: 'oi', envio_id: 'xyz' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('dados_invalidos');
  });
});
