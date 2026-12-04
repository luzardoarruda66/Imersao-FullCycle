import { as, signUp } from './support/http.js';
import { createTestApp, type ClientConnection, type TestApp } from './support/test-app.js';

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
