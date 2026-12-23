import { v7 as uuidv7 } from 'uuid';
import { runContas } from '../src/cli/contas.command.js';
import { EventPublisher } from '../src/realtime/event-publisher.service.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

const ASSISTENTE: CatalogEntryInput = {
  id: 'assistente',
  nome: 'Assistente',
  usuario: 'assistente',
  descricao: 'Responde perguntas gerais e ajuda a redigir e resumir textos.',
};

interface BotRow {
  id: string;
  name: string;
  username: string;
  description: string;
  type: string;
  email: string | null;
  password_hash: string | null;
  connected: boolean;
  out_of_catalog: boolean;
  updated_at: Date;
}

describe('Bot e catálogo (e2e)', () => {
  let t: TestApp;
  let ana: Person;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
  });
  afterEach(() => t.close());

  const bots = async () =>
    (await t.dataSource.query(
      `SELECT id, name, username, description, type, email, password_hash, connected, out_of_catalog, updated_at FROM people WHERE type = 'bot' ORDER BY agent_id`,
    )) as BotRow[];
  const botByAgent = async (agentId: string) =>
    ((await t.dataSource.query(`SELECT id FROM people WHERE agent_id = $1`, [agentId])) as { id: string }[])[0]!.id;
  const registered = async () => {
    expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
    return botByAgent('assistente');
  };

  describe('registro do catálogo', () => {
    it('registro cria o bot desconectado', async () => {
      expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
      expect(await bots()).toEqual([
        expect.objectContaining({
          name: 'Assistente',
          username: 'assistente',
          description: ASSISTENTE.descricao,
          type: 'bot',
          email: null,
          password_hash: null,
          connected: false,
          out_of_catalog: false,
        }),
      ]);
    });

    it('registro normaliza o @ e apara nome e descrição', async () => {
      const res = await t.registerCatalog([{ ...ASSISTENTE, usuario: '@Assistente', nome: '  Assistente  ', descricao: ' Ajuda. ' }]);
      expect(res.status).toBe(204);
      expect(await bots()).toEqual([expect.objectContaining({ username: 'assistente', name: 'Assistente', description: 'Ajuda.' })]);
    });

    it('registro atualiza nome e descrição sem mudar a conexão', async () => {
      const id = await registered();
      // A conexão nasce na fatia 2; aqui o teste a liga direto para ver que o registro não mexe nela.
      await t.dataSource.query(`UPDATE people SET connected = true WHERE id = $1`, [id]);
      expect((await t.registerCatalog([{ ...ASSISTENTE, nome: 'Assistente Geral', descricao: 'Outra descrição.' }])).status).toBe(204);
      expect(await bots()).toEqual([
        expect.objectContaining({ id, name: 'Assistente Geral', description: 'Outra descrição.', connected: true }),
      ]);
    });

    it('o mesmo catálogo de novo não muda nada', async () => {
      await registered();
      const [before] = await bots();
      expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
      const after = await bots();
      expect(after).toHaveLength(1);
      expect(after[0]!.updated_at.getTime()).toBe(before!.updated_at.getTime());
    });

    it('agente fora do catálogo e de volta', async () => {
      const id = await registered();
      await t.dataSource.query(`UPDATE people SET connected = true WHERE id = $1`, [id]);
      expect((await t.registerCatalog([])).status).toBe(204);
      expect(await bots()).toEqual([expect.objectContaining({ id, out_of_catalog: true, connected: false })]);
      expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
      expect(await bots()).toEqual([expect.objectContaining({ id, out_of_catalog: false, connected: false })]);
    });

    it('catálogo inválido não grava nada', async () => {
      await registered();
      const [before] = await bots();
      const outro: CatalogEntryInput = { id: 'pesquisador', nome: 'Pesquisador', usuario: 'pesquisador', descricao: 'Pesquisa.' };
      const invalid: { agentes: unknown; campo?: string }[] = [
        // @ de um membro
        { agentes: [ASSISTENTE, { ...outro, usuario: 'ana' }], campo: 'agentes.1.usuario' },
        // @ de um bot de outro agente
        { agentes: [{ ...outro, usuario: 'assistente' }], campo: 'agentes.0.usuario' },
        // id repetido
        { agentes: [ASSISTENTE, { ...outro, id: 'assistente' }] },
        // @ repetido, inclusive com maiúsculas
        { agentes: [{ ...ASSISTENTE }, { ...outro, usuario: '@ASSISTENTE' }] },
        // fora do formato
        { agentes: [{ ...ASSISTENTE, id: 'Com Espaço' }] },
        { agentes: [{ ...ASSISTENTE, usuario: 'a' }] },
        { agentes: [{ ...ASSISTENTE, nome: '   ' }] },
        { agentes: [{ ...ASSISTENTE, descricao: 'x'.repeat(501) }] },
        { agentes: [{ id: 'assistente', nome: 'Assistente', usuario: 'assistente' }] },
        { agentes: Array.from({ length: 101 }, (_, i) => ({ ...outro, id: `agente${i}`, usuario: `agente${i}` })) },
        { agentes: 'nada' },
      ];
      for (const { agentes, campo } of invalid) {
        const res = await t.http().put('/v1/bot/catalogo').set('Authorization', `Bearer ${process.env.BOT_TOKEN}`).send({ agentes });
        expect(res.status, JSON.stringify(agentes).slice(0, 80)).toBe(400);
        expect(res.body.error.code).toBe('dados_invalidos');
        if (campo) expect(res.body.error.details.campos).toEqual([expect.objectContaining({ campo })]);
      }
      expect(await bots()).toEqual([before]);
      expect((await t.dataSource.query(`SELECT count(*)::int AS n FROM people`))[0].n).toBe(2);
    });
  });

  describe('credencial de bot', () => {
    it('rota de bot recusa sem token, com token errado e com sessão', async () => {
      const without = await t.http().put('/v1/bot/catalogo').send({ agentes: [ASSISTENTE] });
      const wrong = await t.registerCatalog([ASSISTENTE], 'token-errado-com-tamanho-suficiente-00');
      const notBearer = await t.http().put('/v1/bot/catalogo').set('Authorization', `Basic ${process.env.BOT_TOKEN}`).send({ agentes: [ASSISTENTE] });
      const session = await as(t, ana.sid).put('/v1/bot/catalogo', { agentes: [ASSISTENTE] });
      for (const res of [without, wrong, notBearer, session]) {
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('credencial_invalida');
      }
      expect(await bots()).toEqual([]);
    });

    it('token de bot não abre rota de sessão', async () => {
      const res = await t.http().get('/v1/eu').set('Authorization', `Bearer ${process.env.BOT_TOKEN}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('sessao_invalida');
    });
  });

  describe('o bot fica fora das listas de membros', () => {
    it('bot fica fora da busca, do Perfil, dos membros, da conversa direta e do convite', async () => {
      const botId = await registered();

      const search = await as(t, ana.sid).get('/v1/pessoas?busca=assist');
      expect(search.body.pessoas).toEqual([]);
      const all = await as(t, ana.sid).get('/v1/pessoas');
      expect(all.body.pessoas.map((p: { id: string }) => p.id)).not.toContain(botId);

      const profile = await as(t, ana.sid).get(`/v1/pessoas/${botId}`);
      expect(profile.status).toBe(404);
      expect(profile.body.error.code).toBe('pessoa_inexistente');

      const members = await as(t, ana.sid).get('/v1/membros');
      expect(members.body.membros).toEqual([{ id: ana.id, nome: 'Ana' }]);

      const direct = await as(t, ana.sid).post('/v1/conversas/diretas', { membro_id: botId });
      expect(direct.status).toBe(404);
      expect(direct.body.error.code).toBe('nao_encontrado');

      const channel = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'privado', tipo: 'privado' })).body.id as string;
      const invite = await as(t, ana.sid).post(`/v1/conversas/${channel}/participantes`, { membros_ids: [botId] });
      expect(invite.status).toBe(400);
      expect(invite.body.error.code).toBe('dados_invalidos');
    });

    it('mensagem em canal público não conta nem notifica o bot', async () => {
      const botId = await registered();
      const bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
      const channel = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'geral', tipo: 'publico' })).body.id as string;
      const sent = await as(t, ana.sid).post(`/v1/conversas/${channel}/mensagens`, { texto: 'oi @assistente e @bia', envio_id: uuidv7() });
      expect(sent.status).toBe(201);

      const readStates = await t.dataSource.query(`SELECT person_id FROM conversation_read_states WHERE conversation_id = $1`, [channel]);
      expect(readStates.map((row: { person_id: string }) => row.person_id)).not.toContain(botId);
      expect(readStates.map((row: { person_id: string }) => row.person_id)).toContain(bia.id);
      const notified = await t.dataSource.query(`SELECT person_id FROM notifications`);
      expect(notified).toEqual([{ person_id: bia.id }]);
    });

    it('presença e Perfil não são publicados para o bot', async () => {
      const botId = await registered();
      const publisher = t.app.get(EventPublisher);
      const live = vi.spyOn(publisher, 'publishLive');
      const stored = vi.spyOn(publisher, 'publish');

      const bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
      const watcher = await t.connect({ cookie: bia.sid });
      await watcher.waitFor(() => watcher.ready.length === 1);
      const conn = await t.connect({ cookie: ana.sid });
      await conn.waitFor(() => conn.ready.length === 1);
      await watcher.waitFor(() => watcher.presence.some((e) => e.dados.id === ana.id));
      expect((await as(t, ana.sid).put('/v1/eu/perfil', { nome: 'Ana Souza' })).status).toBe(200);
      await watcher.waitFor(() => watcher.events.some((e) => e.tipo === 'perfil_atualizado'));

      const recipients = [...live.mock.calls, ...stored.mock.calls].map(([personId]) => personId);
      expect(recipients).toContain(bia.id);
      expect(recipients).not.toContain(botId);
    });
  });

  describe('o @ do bot e o banco', () => {
    it('contas não cria nem renomeia membro com o @ de um agente', async () => {
      await registered();
      const created = await runContas(['criar', 'bia@empresa.com', 'assistente', 'Bia'], t.app);
      expect(created.code).toBe(1);
      expect(created.err).toBe('O @assistente já está em uso.');
      const renamed = await runContas(['definir-usuario', 'ana@empresa.com', '@Assistente'], t.app);
      expect(renamed.code).toBe(1);
      expect(renamed.err).toBe('O @assistente já está em uso.');
    });

    it('o banco recusa membro sem e-mail e bot com e-mail', async () => {
      const memberWithoutEmail = t.dataSource.query(
        `INSERT INTO people (id, name, username, password_hash) VALUES ($1, 'Sem', 'sem.email', 'hash')`,
        [uuidv7()],
      );
      await expect(memberWithoutEmail).rejects.toThrow(/people_shape_check/);
      const botWithEmail = t.dataSource.query(
        `INSERT INTO people (id, name, username, email, type, agent_id, description) VALUES ($1, 'Bot', 'bot.email', 'bot@empresa.com', 'bot', 'bot', 'Desc')`,
        [uuidv7()],
      );
      await expect(botWithEmail).rejects.toThrow(/people_shape_check/);
    });
  });
});
