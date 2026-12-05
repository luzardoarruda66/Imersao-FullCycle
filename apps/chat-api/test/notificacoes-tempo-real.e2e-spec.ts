import type { ChatEvent } from 'chat-events';
import { v7 as uuidv7 } from 'uuid';
import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;
type Created = Extract<ChatEvent, { tipo: 'notificacao_criada' }>;
type Read = Extract<ChatEvent, { tipo: 'notificacoes_lidas' }>;
type Updated = Extract<ChatEvent, { tipo: 'notificacao_atualizada' }>;
type Removed = Extract<ChatEvent, { tipo: 'notificacao_removida' }>;
const updatedEvents = (client: ClientConnection) => client.events.filter((e): e is Updated => e.tipo === 'notificacao_atualizada');
const removedEvents = (client: ClientConnection) => client.events.filter((e): e is Removed => e.tipo === 'notificacao_removida');
const readEvents = (client: ClientConnection) => client.events.filter((e): e is Read => e.tipo === 'notificacoes_lidas');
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

  const list = async (person: Person) =>
    (await as(t, person.sid).get('/v1/notificacoes')).body.notificacoes as { id: string; trecho: string; lida: boolean }[];
  const readConversation = (person: Person, conversation: string, mensagem_id: string) =>
    as(t, person.sid).post(`/v1/conversas/${conversation}/leitura`, { mensagem_id });

  it('ler a conversa marca as notificações das mensagens até a posição, e só dela', async () => {
    const client = await connect(bia);
    const first = (await send(direta, 'um')).body.id as string;
    await send(direta, 'dois');
    await send(geral, 'oi @bia');
    expect((await readConversation(bia, direta, first)).status).toBe(200);
    await client.waitFor(() => readEvents(client).length === 1);
    const items = await list(bia);
    expect(items.map((n) => [n.trecho, n.lida])).toEqual([
      ['oi @bia', false],
      ['dois', false],
      ['um', true],
    ]);
    expect(readEvents(client)[0]!.dados).toEqual({ ids: [items[2]!.id], nao_lidas: { todas: 2, mencoes: 1, diretas: 1 } });
    // De novo, sem nada a marcar: nenhum evento.
    await readConversation(bia, direta, first);
    await send(direta, 'três');
    await client.waitFor(() => created(client).length === 4);
    expect(readEvents(client)).toHaveLength(1);
  });

  it('o clique marca uma; repetir não faz nada; a de outra pessoa não existe', async () => {
    const client = await connect(bia);
    await send(direta, 'um');
    await send(direta, 'dois');
    const [second] = await list(bia);
    for (let i = 0; i < 2; i++) {
      const res = await as(t, bia.sid).post(`/v1/notificacoes/${second!.id}/leitura`, {});
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ todas: 1, mencoes: 0, diretas: 1 });
    }
    await send(direta, 'três');
    await client.waitFor(() => created(client).length === 3);
    expect(readEvents(client).map((e) => e.dados.ids)).toEqual([[second!.id]]);
    for (const [person, id] of [
      [caio, second!.id],
      [bia, uuidv7()],
      [bia, 'qualquer'],
    ] as const) {
      const res = await as(t, person.sid).post(`/v1/notificacoes/${id}/leitura`, {});
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('notificacao_inexistente');
    }
    expect((await as(t, undefined).post(`/v1/notificacoes/${second!.id}/leitura`, {})).status).toBe(401);
  });

  it('marcar tudo vai até a informada, deixa a mais nova e não mexe nas não lidas das conversas', async () => {
    const client = await connect(bia);
    await send(direta, 'um');
    await send(geral, 'oi @bia');
    const [newest] = await list(bia);
    await send(direta, 'chegou depois');
    const res = await as(t, bia.sid).post('/v1/notificacoes/leitura', { ate: newest!.id });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ todas: 1, mencoes: 0, diretas: 1 });
    expect((await list(bia)).map((n) => n.lida)).toEqual([false, true, true]);
    await client.waitFor(() => readEvents(client).length === 1);
    expect(readEvents(client)[0]!.dados).toEqual({ ate: { id: newest!.id, criada_em: expect.any(String) }, nao_lidas: res.body });
    const conversations = (await as(t, bia.sid).get('/v1/conversas')).body;
    expect(conversations.diretas[0].nao_lidas).toBe(2);
    // Repetir é sucesso sem efeito.
    expect((await as(t, bia.sid).post('/v1/notificacoes/leitura', { ate: newest!.id })).body).toEqual(res.body);
    expect((await as(t, caio.sid).post('/v1/notificacoes/leitura', { ate: newest!.id })).status).toBe(404);
    expect((await as(t, bia.sid).post('/v1/notificacoes/leitura', {})).status).toBe(400);
  });

  const edit = async (conversation: string, id: string, texto: string) =>
    expect((await as(t, ana.sid).patch(`/v1/conversas/${conversation}/mensagens/${id}`, { texto })).status).toBe(200);
  const erase = async (conversation: string, id: string) =>
    expect((await as(t, ana.sid).delete(`/v1/conversas/${conversation}/mensagens/${id}`)).status).toBe(200);

  it('menção acrescentada notifica só quem ainda não leu a mensagem', async () => {
    const unseen = await connect(bia);
    const seen = await connect(caio);
    const id = (await send(geral, 'sem ninguém')).body.id as string;
    expect((await readConversation(caio, geral, id)).status).toBe(200);
    await edit(geral, id, 'agora @bia e @caio');
    await unseen.waitFor(() => created(unseen).length === 1);
    expect(created(unseen)[0]!.dados.notificacao).toMatchObject({ mensagem_id: id, mencao: true, trecho: 'agora @bia e @caio', lida: false });
    expect(await list(caio)).toEqual([]);
    expect(created(seen)).toEqual([]);
  });

  it('menção tirada remove a do canal; na direta só tira a marca; quem continua recebe o trecho novo', async () => {
    const client = await connect(bia);
    const other = await connect(caio);
    const channel = (await send(geral, 'oi @bia e @caio')).body.id as string;
    const direct = (await send(direta, 'viu @bia?')).body.id as string;
    await client.waitFor(() => created(client).length === 2);
    await edit(geral, channel, 'oi @caio');
    await client.waitFor(() => removedEvents(client).length === 1);
    expect(removedEvents(client)[0]!.dados).toEqual({
      notificacao_id: created(client)[0]!.dados.notificacao.id,
      nao_lidas: { todas: 1, mencoes: 1, diretas: 1 },
    });
    await other.waitFor(() => updatedEvents(other).length === 1);
    expect(updatedEvents(other)[0]!.dados).toMatchObject({ notificacao: { trecho: 'oi @caio', mencao: true }, nao_lidas: { todas: 1 } });
    await edit(direta, direct, 'viu?');
    await client.waitFor(() => updatedEvents(client).length === 1);
    expect(updatedEvents(client)[0]!.dados).toMatchObject({
      notificacao: { trecho: 'viu?', mencao: false, direta: true },
      nao_lidas: { todas: 1, mencoes: 0, diretas: 1 },
    });
    // Mencionar de novo marca a mesma notificação, sem criar outra.
    await edit(direta, direct, 'viu @bia?');
    await client.waitFor(() => updatedEvents(client).length === 2);
    expect((await list(bia)).map((n) => n.trecho)).toEqual(['viu @bia?']);
    expect(created(client)).toHaveLength(2);
  });

  it('apagar remove as notificações da mensagem e desce o total, lida ou não', async () => {
    const client = await connect(bia);
    const first = (await send(direta, 'um')).body.id as string;
    const second = (await send(direta, 'dois')).body.id as string;
    await readConversation(bia, direta, first);
    await erase(direta, first);
    await erase(direta, second);
    await erase(direta, second);
    await client.waitFor(() => removedEvents(client).length === 2);
    expect(removedEvents(client).map((e) => e.dados.nao_lidas.todas)).toEqual([1, 0]);
    expect(await list(bia)).toEqual([]);
  });

  it('a reposição não devolve texto apagado nem trecho velho', async () => {
    const live = await connect(bia);
    await send(direta, 'marco');
    await live.waitFor(() => created(live).length === 1);
    const lastEvent = live.events.at(-1)!.id;
    live.socket.disconnect();
    const gone = (await send(direta, 'segredo apagado')).body.id as string;
    const changed = (await send(direta, 'segredo antigo')).body.id as string;
    await edit(direta, changed, 'texto novo');
    await erase(direta, gone);
    const back = await connect(bia, lastEvent);
    await back.waitFor(() => removedEvents(back).length === 1);
    expect(created(back).map((e) => [e.dados.notificacao.trecho, e.dados.notificacao.lida])).toEqual([
      ['', true],
      ['texto novo', false],
    ]);
    expect(JSON.stringify(back.events.filter((e) => e.tipo.startsWith('notificacao')))).not.toContain('segredo');
  });
});
