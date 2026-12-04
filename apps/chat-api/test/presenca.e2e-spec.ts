import { PresenceService } from '../src/presence/presence.service.js';
import { as, signUp } from './support/http.js';
import { PASSWORD, createTestApp, sidFrom, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

const WAIT = 400;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Presença automática (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let watcher: ClientConnection;

  beforeEach(async () => {
    t = await createTestApp({ awayWaitMs: WAIT });
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    watcher = await open(bia);
  });
  afterEach(() => t.close());

  async function open(person: Person, lastEvent?: string) {
    const conn = await t.connect({ cookie: person.sid, lastEvent });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  }
  const changes = (conn = watcher) =>
    conn.presence.filter((event) => event.dados.id === ana.id).map((event) => event.dados.presenca as string);
  const presenceOfAna = async () => (await as(t, bia.sid).get(`/v1/pessoas/${ana.id}`)).body.presenca as string;

  it('fica disponível na primeira conexão e ausente só depois da espera sem nenhuma', async () => {
    expect(await presenceOfAna()).toBe('ausente');
    const tabs = [await open(ana), await open(ana)];
    await watcher.waitFor(() => changes().length === 1);
    expect(await presenceOfAna()).toBe('online');

    tabs[0]!.close();
    await pause(WAIT * 2);
    expect(await presenceOfAna()).toBe('online');

    const closed = Date.now();
    tabs[1]!.close();
    await pause(WAIT / 4);
    expect(await presenceOfAna()).toBe('online');
    await watcher.waitFor(() => changes().length === 2);
    expect(Date.now() - closed).toBeGreaterThanOrEqual(WAIT - 20);
    expect(changes()).toEqual(['online', 'ausente']);
    expect(await presenceOfAna()).toBe('ausente');
  });

  it('reconectar dentro da espera, como ao recarregar, não publica nada', async () => {
    const tab = await open(ana);
    await watcher.waitFor(() => changes().length === 1);
    tab.close();
    await pause(WAIT / 4);
    await open(ana);
    await pause(WAIT * 2);
    expect(changes()).toEqual(['online']);
  });

  it('quem saiu fica ausente se não houver outra conexão', async () => {
    await open(ana);
    await watcher.waitFor(() => changes().length === 1);
    await as(t, ana.sid).delete('/v1/sessoes/atual').expect(204);
    await watcher.waitFor(() => changes().length === 2);
    expect(await presenceOfAna()).toBe('ausente');
  });

  it('a mudança não entra na reposição', async () => {
    const since = watcher.ready[0]!.ultimo_evento!;
    watcher.close();
    await open(ana);
    await pause(100);
    const back = await open(bia, since);
    expect(changes(back)).toEqual([]);
  });

  it('vem na busca, no Perfil, no próprio membro e nas conversas diretas', async () => {
    const direct = (await as(t, bia.sid).post('/v1/conversas/diretas', { membro_id: ana.id })).body;
    expect(direct).toMatchObject({ pessoa_id: ana.id, presenca: 'ausente' });
    await open(ana);
    expect((await as(t, bia.sid).get('/v1/pessoas?busca=ana')).body.pessoas[0]).toMatchObject({ id: ana.id, presenca: 'online' });
    expect((await as(t, bia.sid).get('/v1/conversas')).body.diretas[0]).toMatchObject({ pessoa_id: ana.id, presenca: 'online' });
    expect((await as(t, bia.sid).get(`/v1/conversas/${direct.id}`)).body).toMatchObject({ presenca: 'online' });
    expect((await as(t, bia.sid).get('/v1/eu')).body.perfil).toMatchObject({ id: bia.id, presenca: 'online' });
  });
});

describe('Ausência manual (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let watcher: ClientConnection;

  beforeEach(async () => {
    t = await createTestApp({ awayWaitMs: WAIT });
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    watcher = await t.connect({ cookie: bia.sid });
    await watcher.waitFor(() => watcher.ready.length === 1);
  });
  afterEach(() => t.close());

  const mark = (ausente: unknown, sid: string | undefined = ana.sid) => as(t, sid).put('/v1/eu/presenca', { ausente });
  const connect = async (sid = ana.sid) => {
    const conn = await t.connect({ cookie: sid });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  const changes = () => watcher.presence.filter((event) => event.dados.id === ana.id).map((event) => event.dados.presenca as string);
  const me = async (sid = ana.sid) => (await as(t, sid).get('/v1/eu')).body;

  it('prevalece sobre as conexões e volta ao automático', async () => {
    await connect();
    await watcher.waitFor(() => changes().length === 1);
    expect((await mark(true)).body).toEqual({ ausente_manual: true, presenca: 'ausente' });
    await connect();
    expect(await me()).toMatchObject({ ausente_manual: true, perfil: { presenca: 'ausente' } });
    expect((await mark(false)).body).toEqual({ ausente_manual: false, presenca: 'online' });
    await watcher.waitFor(() => changes().length === 3);
    await pause(100);
    expect(changes()).toEqual(['online', 'ausente', 'online']);
  });

  it('sem conexão, marcar e desmarcar não muda a presença nem publica', async () => {
    expect((await mark(true)).body.presenca).toBe('ausente');
    expect((await mark(false)).body).toEqual({ ausente_manual: false, presenca: 'ausente' });
    await pause(100);
    expect(changes()).toEqual([]);
  });

  it('sobrevive a sair e entrar, vale na outra sessão e é lida de novo na subida', async () => {
    await mark(true);
    await as(t, ana.sid).delete('/v1/sessoes/atual').expect(204);
    const res = await t.http().post('/v1/sessoes').set('X-Forwarded-For', '10.0.0.3').send({ email: 'ana@empresa.com', senha: PASSWORD });
    const sid = sidFrom(res)!;
    expect((await me(sid)).ausente_manual).toBe(true);
    await t.app.get(PresenceService).onModuleInit();
    await connect(sid);
    expect((await me(sid)).perfil.presenca).toBe('ausente');
    expect(changes()).toEqual([]);
  });

  it('recusa corpo que não diz sim ou não, e quem não tem sessão; ninguém marca outra pessoa', async () => {
    for (const body of ['sim', undefined, 1]) expect((await mark(body)).body.error.code).toBe('dados_invalidos');
    expect((await as(t, undefined).put('/v1/eu/presenca', { ausente: true })).status).toBe(401);
    await as(t, ana.sid).put('/v1/eu/presenca', { ausente: true, id: bia.id }).expect(200);
    expect((await me(bia.sid)).ausente_manual).toBe(false);
  });
});
