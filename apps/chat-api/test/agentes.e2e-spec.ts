import { runContas } from '../src/cli/contas.command.js';
import { PersonEntity } from '../src/database/entities/person.entity.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

const ASSISTENTE: CatalogEntryInput = {
  id: 'assistente',
  nome: 'Assistente',
  usuario: 'assistente',
  descricao: 'Assistente de IA do workspace.',
};
const VENDAS: CatalogEntryInput = { id: 'vendas', nome: 'Analista de vendas', usuario: 'vendas', descricao: 'Dados de vendas.' };

describe('Lista e conexão dos agentes (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
  });
  afterEach(() => t.close());

  const botId = async (agentId: string) =>
    ((await t.dataSource.query(`SELECT id FROM people WHERE agent_id = $1`, [agentId])) as { id: string }[])[0]!.id;
  const makeAdmin = (personId: string, jobTitle: string | null = null) =>
    t.dataSource.getRepository(PersonEntity).update({ id: personId }, { isAdmin: true, jobTitle });
  /** O Assistente e o Analista no catálogo; depois o Analista sai dele e fica "fora do catálogo". */
  const withCatalog = async () => {
    expect((await t.registerCatalog([ASSISTENTE, VENDAS])).status).toBe(204);
    expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
    return { assistente: await botId('assistente'), vendas: await botId('vendas') };
  };
  const connection = (person: Person, id: string, body: unknown) => as(t, person.sid).put(`/v1/agentes/${id}/conexao`, body);
  const connectedInDb = async (id: string) =>
    ((await t.dataSource.query(`SELECT connected FROM people WHERE id = $1`, [id])) as { connected: boolean }[])[0]!.connected;

  it('lista os agentes do catálogo e os administradores, para todo membro', async () => {
    const { assistente } = await withCatalog();
    await makeAdmin(ana.id, 'Gerente');
    const caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    await makeAdmin(caio.id);
    const expected = {
      agentes: [{ id: assistente, nome: 'Assistente', usuario: 'assistente', descricao: ASSISTENTE.descricao, conectado: false }],
      administradores: [
        { id: ana.id, nome: 'Ana', usuario: 'ana', cargo: 'Gerente', presenca: 'ausente' },
        { id: caio.id, nome: 'Caio', usuario: 'caio', cargo: null, presenca: 'ausente' },
      ],
    };
    for (const person of [ana, bia]) {
      const res = await as(t, person.sid).get('/v1/agentes');
      expect(res.status).toBe(200);
      expect(res.body).toEqual(expected);
    }
    // Presença viva: com a conexão aberta, a administradora aparece disponível.
    const tab = await t.connect({ cookie: ana.sid });
    await tab.waitFor(() => tab.ready.length === 1);
    expect((await as(t, bia.sid).get('/v1/agentes')).body.administradores[0]).toMatchObject({ id: ana.id, presenca: 'online' });
    expect((await as(t, undefined).get('/v1/agentes')).body.error.code).toBe('sessao_invalida');
  });

  it('lista em ordem de nome', async () => {
    expect((await t.registerCatalog([VENDAS, { ...ASSISTENTE, nome: 'Zeca' }, { id: 'beto', nome: 'Beto', usuario: 'beto', descricao: 'B.' }])).status).toBe(204);
    await makeAdmin(bia.id);
    await makeAdmin(ana.id);
    const body = (await as(t, ana.sid).get('/v1/agentes')).body;
    expect(body.agentes.map((agent: { nome: string }) => agent.nome)).toEqual(['Analista de vendas', 'Beto', 'Zeca']);
    expect(body.administradores.map((admin: { nome: string }) => admin.nome)).toEqual(['Ana', 'Bia']);
  });

  it('lista sem administrador', async () => {
    await withCatalog();
    const res = await as(t, bia.sid).get('/v1/agentes');
    expect(res.status).toBe(200);
    expect(res.body.administradores).toEqual([]);
    expect(res.body.agentes).toHaveLength(1);
  });

  it('administrador conecta e desconecta', async () => {
    const { assistente } = await withCatalog();
    await makeAdmin(ana.id);
    const agent = { id: assistente, nome: 'Assistente', usuario: 'assistente', descricao: ASSISTENTE.descricao };
    const on = await connection(ana, assistente, { conectado: true });
    expect(on.status).toBe(200);
    expect(on.body).toEqual({ ...agent, conectado: true });
    expect((await as(t, bia.sid).get('/v1/agentes')).body.agentes).toEqual([{ ...agent, conectado: true }]);
    const off = await connection(ana, assistente.toUpperCase(), { conectado: false });
    expect(off.status).toBe(200);
    expect(off.body).toEqual({ ...agent, conectado: false });
    expect((await as(t, bia.sid).get('/v1/agentes')).body.agentes).toEqual([{ ...agent, conectado: false }]);
  });

  it('o mesmo estado de novo responde 200 sem mudar', async () => {
    const { assistente } = await withCatalog();
    await makeAdmin(ana.id);
    expect((await connection(ana, assistente, { conectado: true })).status).toBe(200);
    const before = ((await t.dataSource.query(`SELECT updated_at FROM people WHERE id = $1`, [assistente])) as { updated_at: Date }[])[0]!;
    const again = await connection(ana, assistente, { conectado: true });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ id: assistente, conectado: true });
    const after = ((await t.dataSource.query(`SELECT updated_at FROM people WHERE id = $1`, [assistente])) as { updated_at: Date }[])[0]!;
    expect(after.updated_at).toEqual(before.updated_at);
    const off = await connection(ana, assistente, { conectado: false });
    expect((await connection(ana, assistente, { conectado: false })).body).toEqual(off.body);
  });

  it('quem não administra recebe somente_administrador', async () => {
    const { assistente } = await withCatalog();
    for (const id of [assistente, '019b0000-0000-7000-8000-000000000000', 'nao-e-uuid']) {
      const res = await connection(bia, id, { conectado: true });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('somente_administrador');
    }
    expect(await connectedInDb(assistente)).toBe(false);
  });

  it('papel retirado com a lista aberta é recusado', async () => {
    const { assistente } = await withCatalog();
    await makeAdmin(ana.id);
    expect((await as(t, ana.sid).get('/v1/agentes')).body.administradores).toEqual([expect.objectContaining({ id: ana.id })]);
    expect((await runContas(['tirar-admin', 'ana@empresa.com'], t.app)).code).toBe(0);
    const res = await connection(ana, assistente, { conectado: true });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('somente_administrador');
    expect(await connectedInDb(assistente)).toBe(false);
  });

  it('agente inexistente, fora do catálogo ou id inválido', async () => {
    const { vendas } = await withCatalog();
    await makeAdmin(ana.id);
    for (const id of ['019b0000-0000-7000-8000-000000000000', 'nao-e-uuid', bia.id, vendas]) {
      const res = await connection(ana, id, { conectado: true });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('agente_inexistente');
    }
    expect(await connectedInDb(vendas)).toBe(false);
    expect(await connectedInDb(bia.id)).toBe(false);
  });

  it('corpo inválido', async () => {
    const { assistente } = await withCatalog();
    await makeAdmin(ana.id);
    for (const body of [{}, { conectado: 'sim' }, { conectado: true, extra: 1 }, null]) {
      const res = await connection(ana, assistente, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('dados_invalidos');
    }
    expect(await connectedInDb(assistente)).toBe(false);
  });
});
