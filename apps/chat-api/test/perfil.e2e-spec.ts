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
    const expected = { id: ana.id, usuario: 'ana', ...full };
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

  it('sem sessão, recusa', async () => {
    const res = await save({ sid: undefined }, full);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('sessao_invalida');
  });
});
