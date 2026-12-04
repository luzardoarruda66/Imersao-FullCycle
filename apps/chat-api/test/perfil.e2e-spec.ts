import { as, signUp } from './support/http.js';
import { createTestApp, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Editar o próprio Perfil (e2e HTTP)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
  });
  afterEach(() => t.close());

  const save = (person: Person | { sid: undefined }, body: unknown) => as(t, person.sid).put('/v1/eu/perfil', body);
  const profileOf = async (person: Person) => (await as(t, bia.sid).get(`/v1/pessoas/${person.id}`)).body;
  const full = { nome: 'Ana Souza', cargo: 'Engenheira', telefone: '+55 11 98888-0001', emoji: '🎧', status: 'Focada' };

  it('salva os cinco campos, aparados, e os devolve a quem olha o Perfil e à própria pessoa', async () => {
    const res = await save(ana, { nome: '  Ana Souza ', cargo: ' Engenheira ', telefone: ' +55 11 98888-0001 ', emoji: '🎧', status: '  Focada ' });
    expect(res.status).toBe(200);
    const expected = { id: ana.id, usuario: 'ana', ...full, presenca: 'ausente' };
    expect(res.body).toEqual(expected);
    expect(await profileOf(ana)).toEqual(expected);
    const me = (await as(t, ana.sid).get('/v1/eu')).body;
    expect(me).toMatchObject({ nome: 'Ana Souza', email: 'ana@empresa.com', perfil: expected });
  });

  it('o opcional vazio, só de espaços ou ausente é apagado; emoji e mensagem são independentes', async () => {
    await save(ana, full);
    const res = await save(ana, { nome: 'Ana', cargo: '', telefone: '   ', emoji: '🌴' });
    expect(res.body).toMatchObject({ cargo: null, telefone: null, emoji: '🌴', status: null });
    const onlyText = await save(ana, { nome: 'Ana', status: 'Volto já', emoji: '' });
    expect(onlyText.body).toMatchObject({ emoji: null, status: 'Volto já' });
  });

  it('aceita cada limite e cada emoji da lista, e recusa o que passa, sem salvar nada', async () => {
    const limits = { nome: 80, cargo: 80, telefone: 30, status: 100 };
    const atLimit = Object.fromEntries(Object.entries(limits).map(([field, size]) => [field, 'a'.repeat(size)]));
    expect((await save(ana, atLimit)).status).toBe(200);
    for (const emoji of ['💬', '🎧', '📅', '🍽️', '🏠', '🌴', '🤒']) expect((await save(ana, { ...full, emoji })).status, emoji).toBe(200);
    await save(ana, full);
    const invalid: [string, unknown][] = [
      ...Object.entries(limits).map(([field, size]): [string, unknown] => [field, 'a'.repeat(size + 1)]),
      ['nome', ''],
      ['nome', '   '],
      ['nome', undefined],
      ['emoji', '🚀'],
      ['emoji', 'oi'],
      ['cargo', 42],
      ['status', null],
    ];
    for (const [field, value] of invalid) {
      const res = await save(ana, { ...full, [field]: value });
      expect(res.status, `${field}=${String(value)}`).toBe(400);
      expect(res.body.error.code).toBe('dados_invalidos');
      expect(res.body.error.details.campos.map((c: { campo: string }) => c.campo)).toEqual([field]);
    }
    expect(await profileOf(ana)).toMatchObject(full);
  });

  it('só muda o Perfil de quem tem a sessão: id, @usuário, e-mail e papéis no corpo não valem', async () => {
    const res = await save(ana, { ...full, id: bia.id, usuario: 'outra', email: 'outra@empresa.com', administrador: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: ana.id, usuario: 'ana' });
    expect(await profileOf(bia)).toMatchObject({ nome: 'Bia', cargo: null });
    expect((await as(t, ana.sid).get('/v1/eu')).body).toMatchObject({ email: 'ana@empresa.com', administrador: false });
    expect((await as(t, ana.sid).put(`/v1/pessoas/${bia.id}`, full)).status).toBe(404);
  });

  it('avisa todos os membros em até 1 s, com o Perfil inteiro, e repõe o aviso a quem estava fora', async () => {
    const tabs = [await t.connect({ cookie: ana.sid }), await t.connect({ cookie: bia.sid })];
    await Promise.all(tabs.map((tab) => tab.waitFor(() => tab.ready.length === 1)));
    const times: number[] = [];
    for (let round = 0; round < 20; round++) {
      const started = Date.now();
      expect((await save(ana, { ...full, status: `rodada ${round}` })).status).toBe(200);
      await tabs[1]!.waitFor(() => tabs[1]!.events.length === round + 1);
      times.push(Date.now() - started);
    }
    expect(times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]).toBeLessThanOrEqual(1000);
    const last = { id: ana.id, usuario: 'ana', ...full, status: 'rodada 19' };
    for (const tab of tabs) {
      await tab.waitFor(() => tab.events.length === 20);
      expect(tab.events.at(-1)).toMatchObject({ tipo: 'perfil_atualizado', dados: last });
    }

    const since = tabs[1]!.events.at(-1)!.id;
    tabs[1]!.socket.disconnect();
    await save(ana, { ...full, nome: 'Ana Lima' });
    const back = await t.connect({ cookie: bia.sid, lastEvent: since });
    await back.waitFor(() => back.events.length === 1);
    expect(back.events[0]).toMatchObject({ tipo: 'perfil_atualizado', dados: { id: ana.id, nome: 'Ana Lima' } });
  });

  it('salvar sem mudança, mesmo com espaços a mais, não publica nada', async () => {
    await save(ana, full);
    const tab = await t.connect({ cookie: bia.sid });
    await tab.waitFor(() => tab.ready.length === 1);
    expect((await save(ana, { ...full, nome: '  Ana Souza  ' })).body).toMatchObject(full);
    await save(ana, { ...full, status: 'outra' });
    await tab.waitFor(() => tab.events.length >= 1);
    expect(tab.events.map((event) => (event.dados as { status: string }).status)).toEqual(['outra']);
  });

  it('o nome e o emoji novos saem no autor, na citação, na busca e na conversa direta', async () => {
    const direct = (await as(t, bia.sid).post('/v1/conversas/diretas', { membro_id: ana.id })).body;
    const first = (await as(t, ana.sid).post(`/v1/conversas/${direct.id}/mensagens`, { texto: 'oi' })).body;
    expect(first.autor.emoji).toBeNull();
    await save(ana, full);
    const reply = (await as(t, bia.sid).post(`/v1/conversas/${direct.id}/mensagens`, { texto: 'olá', citacao_id: first.id })).body;
    const author = { id: ana.id, nome: 'Ana Souza', usuario: 'ana', emoji: '🎧' };
    expect(reply.citacao.autor).toEqual(author);
    const history = (await as(t, bia.sid).get(`/v1/conversas/${direct.id}/mensagens`)).body.mensagens;
    expect(history[0].autor).toEqual(author);
    expect(history[1].citacao.autor).toEqual(author);
    expect((await as(t, ana.sid).post(`/v1/conversas/${direct.id}/mensagens`, { texto: 'de novo' })).body.autor).toEqual(author);
    const other = { nome: 'Ana Souza', pessoa_id: ana.id, emoji: '🎧' };
    expect((await as(t, bia.sid).get('/v1/conversas')).body.diretas[0]).toMatchObject(other);
    expect((await as(t, bia.sid).get(`/v1/conversas/${direct.id}`)).body).toMatchObject(other);
    expect((await as(t, bia.sid).get('/v1/pessoas?busca=ana')).body.pessoas[0]).toMatchObject(author);
  });

  it('sem sessão, recusa', async () => {
    const res = await save({ sid: undefined }, full);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('sessao_invalida');
  });
});
