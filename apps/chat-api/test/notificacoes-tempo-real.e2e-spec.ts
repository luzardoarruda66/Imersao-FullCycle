import type { ChatEvent } from 'chat-events';
import { v7 as uuidv7 } from 'uuid';
import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;
type Created = Extract<ChatEvent, { tipo: 'notificacao_criada' }>;
const created = (client: ClientConnection) => client.events.filter((e): e is Created => e.tipo === 'notificacao_criada');
const ZERO = { todas: 0, mencoes: 0, diretas: 0 };

describe('Notificações em tempo real e não lidas (e2e Socket.IO)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let geral: string;
  let direta: string;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    geral = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'geral', tipo: 'publico' })).body.id as string;
    direta = (await as(t, ana.sid).post('/v1/conversas/diretas', { membro_id: bia.id })).body.id as string;
  });
  afterEach(() => t.close());

  const send = (conversation: string, texto: string, extra: object = {}) =>
    as(t, ana.sid).post(`/v1/conversas/${conversation}/mensagens`, { texto, ...extra });
  const unread = async (person: Person) => (await as(t, person.sid).get('/v1/notificacoes/nao-lidas')).body;
  const connect = async (person: Person, ultimo_evento?: string) => {
    const client = await t.connect({ cookie: person.sid, ...(ultimo_evento ? { lastEvent: ultimo_evento } : {}) });
    await client.waitFor(() => client.ready.length === 1);
    return client;
  };

  it('conta as não lidas no total e por aba; a menção direta soma uma vez no total', async () => {
    expect(await unread(bia)).toEqual(ZERO);
    await send(geral, 'oi @bia');
    await send(direta, 'sem menção');
    await send(direta, 'com @bia');
    expect(await unread(bia)).toEqual({ todas: 3, mencoes: 2, diretas: 2 });
    expect(await unread(ana)).toEqual(ZERO);
    expect(await unread(caio)).toEqual(ZERO);
    expect((await as(t, undefined).get('/v1/notificacoes/nao-lidas')).status).toBe(401);
  });

  it('publica notificacao_criada só para quem foi avisado, com o item e as não lidas, e não repete no reenvio', async () => {
    const [forBia, forCaio, forAna] = [await connect(bia), await connect(caio), await connect(ana)];
    const envio_id = uuidv7();
    await send(geral, 'oi @bia', { envio_id });
    await send(geral, 'oi @bia', { envio_id });
    await send(direta, 'segunda');
    await forBia.waitFor(() => created(forBia).length === 2);
    const listed = (await as(t, bia.sid).get('/v1/notificacoes')).body.notificacoes;
    expect(created(forBia).map((e) => e.dados.notificacao)).toEqual([...listed].reverse());
    expect(created(forBia).map((e) => e.dados.nao_lidas)).toEqual([
      { todas: 1, mencoes: 1, diretas: 0 },
      { todas: 2, mencoes: 1, diretas: 1 },
    ]);
    await send(geral, 'oi @caio');
    await forCaio.waitFor(() => created(forCaio).length === 1);
    expect(created(forBia)).toHaveLength(2);
    expect(created(forAna)).toEqual([]);
  });

  it('repõe depois de uma queda a notificação que a pessoa não viu', async () => {
    const first = await connect(bia);
    await send(direta, 'antes');
    await first.waitFor(() => created(first).length === 1);
    const last = first.events.at(-1)!.id;
    first.socket.disconnect();
    await send(direta, 'durante a queda');
    const second = await connect(bia, last);
    await second.waitFor(() => created(second).length === 1);
    expect(created(second)[0]!.dados).toMatchObject({ notificacao: { trecho: 'durante a queda' }, nao_lidas: { todas: 2 } });
  });
});
