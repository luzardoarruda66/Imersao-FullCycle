import { AgentRequestsService } from '../src/agents/agent-requests.service.js';
import { AGENT_REQUEST_VALIDITY_MS } from '../src/config/values.js';
import { MessagesService } from '../src/conversations/messages.service.js';
import { PersonEntity } from '../src/database/entities/person.entity.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;
type Counts = { nao_lidas: number; mencoes: number };

const entry = (id: string, nome: string): CatalogEntryInput => ({ id, nome, usuario: id, descricao: `${nome}.` });
const NOTICE = 'O Assistente foi desconectado e não vai responder a este pedido.';

describe('Desconexão no meio do pedido (e2e)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let davi: Person;
  let assistente: string;

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    davi = await signUp(t, 'davi@empresa.com', 'Davi', '10.0.0.4');
    await t.dataSource.getRepository(PersonEntity).update({ id: ana.id }, { isAdmin: true });
    expect((await t.registerCatalog([entry('assistente', 'Assistente'), entry('pesquisador', 'Pesquisador')])).status).toBe(204);
    assistente = await t.connectAgent('assistente');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    return t.close();
  });

  let channels = 0;
  const channel = async () => (await as(t, ana.sid).post('/v1/conversas/canais', { nome: `canal-${++channels}`, tipo: 'publico' })).body.id as string;
  const direct = async () => (await as(t, bia.sid).post('/v1/conversas/diretas', { membro_id: caio.id })).body.id as string;
  const send = (person: Person, conversa: string, texto: string) => as(t, person.sid).post(`/v1/conversas/${conversa}/mensagens`, { texto });
  /** Um pedido aberto ao Assistente, de quem é dado, na conversa dada. */
  const openRequest = async (person: Person, conversa: string) => {
    const res = await send(person, conversa, '@assistente, oi');
    expect(res.status).toBe(201);
    return { conversa, pedido: res.body.pedidos[0].id as string, mensagem: res.body.id as string };
  };
  const disconnect = () => as(t, ana.sid).put(`/v1/agentes/${assistente}/conexao`, { conectado: false });
  const requestRow = async (id: string) =>
    ((await t.dataSource.query(`SELECT state, closed_at FROM agent_requests WHERE id = $1`, [id])) as { state: string; closed_at: Date | null }[])[0]!;
  const actionsOf = (id: string) =>
    t.dataSource.query(`SELECT type, message_id FROM bot_actions WHERE agent_request_id = $1 ORDER BY type`, [id]) as Promise<{ type: string; message_id: string }[]>;
  const botMessages = () =>
    t.dataSource.query(`SELECT id, conversation_id, text, quoted_message_id FROM messages WHERE author_id = $1 ORDER BY id`, [assistente]) as Promise<
      { id: string; conversation_id: string; text: string; quoted_message_id: string }[]
    >;
  const counts = async (person: Person): Promise<Record<string, Counts>> => {
    const body = (await as(t, person.sid).get('/v1/conversas')).body;
    const all = [...body.canais_publicos, ...body.canais_privados, ...body.diretas] as (Counts & { id: string })[];
    return Object.fromEntries(all.map((c) => [c.id, { nao_lidas: c.nao_lidas, mencoes: c.mencoes }]));
  };
  const listen = async (person: Person) => {
    const conn = await t.connect({ cookie: person.sid });
    await conn.waitFor(() => conn.ready.length === 1);
    return conn;
  };
  /** Os eventos desta tarefa, na ordem em que chegaram: o agente, as mensagens do bot e o falso. */
  const flow = (conn: ClientConnection) =>
    conn.events.flatMap((e) => {
      if (e.tipo === 'agente_atualizado') return [`agente:${String(e.dados.conectado)}`];
      if (e.tipo === 'mensagem_criada' && e.dados.mensagem.autor.bot) return [`mensagem:${e.dados.mensagem.id as string}`];
      if (e.tipo === 'agente_respondendo' && !e.dados.respondendo) return [`falso:${e.dados.pedido_id as string}`];
      return [];
    });
  /** Uma mensagem qualquer de Davi num canal público: quando ela chega, o que tinha de chegar antes já chegou. */
  const barrier = async (...conns: ClientConnection[]) => {
    const conversa = await channel();
    const res = await send(davi, conversa, 'marco');
    for (const conn of conns) await conn.waitFor(() => conn.events.some((e) => e.tipo === 'mensagem_criada' && e.dados.mensagem.id === res.body.id));
  };
  const expire = async (pedido: string) => {
    const [row] = (await t.dataSource.query(`SELECT created_at FROM agent_requests WHERE id = $1`, [pedido])) as { created_at: Date }[];
    t.clock.advance(row!.created_at.getTime() + AGENT_REQUEST_VALIDITY_MS - t.clock.now());
  };
  /** O cenário do CA2: dois pedidos de Ana num canal público e um de Bia na conversa direta com Caio. */
  const scenario = async () => {
    const publico = await channel();
    const direta = await direct();
    const first = await openRequest(ana, publico);
    const second = await openRequest(bia, direta);
    const third = await openRequest(ana, publico);
    return { publico, direta, requests: [first, second, third] };
  };

  describe('ordem das travas dos pedidos', () => {
    /** Dois pedidos vencidos na mesma conversa, gravados com o de id maior primeiro: a ordem física contraria a dos ids. */
    const twoExpired = async () => {
      const conversa = await channel();
      const { mensagem } = await openRequest(ana, conversa);
      const outra = (await send(ana, conversa, 'outra')).body.id as string;
      await t.dataSource.query(`DELETE FROM agent_requests`);
      const low = '0190a1b2-c3d4-7e5f-8a9b-000000000001';
      const high = '0190a1b2-c3d4-7e5f-8a9b-000000000002';
      const createdAt = new Date(t.clock.now() - AGENT_REQUEST_VALIDITY_MS - 60_000);
      for (const [id, message] of [[high, mensagem], [low, outra]]) {
        await t.dataSource.query(
          `INSERT INTO agent_requests (id, message_id, bot_id, requester_id, conversation_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, message, assistente, ana.id, conversa, createdAt],
        );
      }
      return { conversa, low, high };
    };

    it.each([
      ['a leitura da conversa', (conversa: string) => as(t, ana.sid).get(`/v1/conversas/${conversa}`)],
      ['a desconexão', () => disconnect()],
    ])('%s trava os pedidos em ordem de id', async (_, act) => {
      const { conversa, low, high } = await twoExpired();
      const holder = t.dataSource.createQueryRunner();
      try {
        await holder.startTransaction();
        await holder.query(`SELECT 1 FROM agent_requests WHERE id = $1 FOR UPDATE`, [low]);
        const running = act(conversa).then((res) => res.status);
        // Espera até a operação parar na trava do primeiro pedido.
        await vi.waitFor(async () => {
          const [row] = await t.dataSource.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
          expect(row.n).toBeGreaterThan(0);
        }, 5000);
        // Quem espera o de id menor ainda não pode segurar o maior: seria a metade de um impasse.
        await expect(holder.query(`SELECT 1 FROM agent_requests WHERE id = $1 FOR UPDATE NOWAIT`, [high])).resolves.toHaveLength(1);
        await holder.commitTransaction();
        expect(await running).toBe(200);
        expect((await requestRow(low)).state).toBe('expirado');
        expect((await requestRow(high)).state).toBe('expirado');
      } finally {
        if (holder.isTransactionActive) await holder.rollbackTransaction();
        await holder.release();
      }
    });
  });

  describe('gravação', () => {
    it('desconectar cancela os pedidos abertos e o bot avisa citando cada pedido', async () => {
      const { requests } = await scenario();
      const res = await disconnect();
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: assistente, conectado: false });

      const messages = await botMessages();
      expect(messages).toHaveLength(3);
      for (const request of requests) {
        const row = await requestRow(request.pedido);
        expect(row.state).toBe('cancelado');
        expect(row.closed_at!.getTime()).toBe(t.clock.now());
        const notice = messages.find((m) => m.quoted_message_id === request.mensagem)!;
        expect(notice).toMatchObject({ conversation_id: request.conversa, text: NOTICE });
        expect(await actionsOf(request.pedido)).toEqual([{ type: 'aviso_desconexao', message_id: notice.id }]);
        const history = (await as(t, caio.sid).get(`/v1/conversas/${request.conversa}/mensagens`)).body.mensagens as {
          id: string;
          autor: { bot: boolean };
          texto: string;
          citacao: { id: string };
          mencoes: unknown[];
        }[];
        expect(history.find((m) => m.id === notice.id)).toMatchObject({
          autor: { id: assistente, nome: 'Assistente', usuario: 'assistente', bot: true },
          texto: NOTICE,
          citacao: { id: request.mensagem },
          mencoes: [],
        });
      }
    });

    it('o aviso soma não lidas sem menção nem notificação', async () => {
      const { publico, direta } = await scenario();
      const before = {
        ana: await counts(ana),
        bia: await counts(bia),
        caio: await counts(caio),
        davi: await counts(davi),
      };
      const notifications = await t.dataSource.query(`SELECT id FROM notifications ORDER BY id`);
      expect((await disconnect()).status).toBe(200);
      const plus = (c: Counts | undefined, n: number) => ({ nao_lidas: (c?.nao_lidas ?? 0) + n, mencoes: c?.mencoes ?? 0 });
      expect((await counts(ana))[publico]).toEqual(plus(before.ana[publico], 2));
      expect((await counts(bia))[publico]).toEqual(plus(before.bia[publico], 2));
      expect((await counts(davi))[publico]).toEqual(plus(before.davi[publico], 2));
      expect((await counts(bia))[direta]).toEqual(plus(before.bia[direta], 1));
      expect((await counts(caio))[direta]).toEqual(plus(before.caio[direta], 1));
      expect((await counts(caio))[publico]).toEqual(plus(before.caio[publico], 2));
      expect(await t.dataSource.query(`SELECT id FROM notifications ORDER BY id`)).toEqual(notifications);
      const ids = (await botMessages()).map((m) => m.id);
      expect(await t.dataSource.query(`SELECT 1 FROM mentions WHERE message_id = ANY($1::uuid[])`, [ids])).toEqual([]);
      expect(await t.dataSource.query(`SELECT 1 FROM conversation_read_states WHERE person_id = $1`, [assistente])).toEqual([]);
    });

    it('pedido já respondido e pedido vencido não ganham aviso', async () => {
      const publico = await channel();
      const replied = await openRequest(ana, publico);
      const reply = await t.botReply(replied.pedido, { texto: 'Pronto', desfecho: 'respondido' });
      expect(reply.status).toBe(201);
      const expired = await openRequest(bia, publico);
      await expire(expired.pedido);
      expect((await disconnect()).status).toBe(200);
      expect((await requestRow(replied.pedido)).state).toBe('respondido');
      expect((await requestRow(expired.pedido)).state).toBe('expirado');
      expect(await actionsOf(replied.pedido)).toEqual([{ type: 'resposta', message_id: reply.body.id }]);
      expect(await actionsOf(expired.pedido)).toEqual([]);
      expect((await botMessages()).map((m) => m.id)).toEqual([reply.body.id]);
    });

    it('desconectar de novo não grava nada', async () => {
      await scenario();
      expect((await disconnect()).status).toBe(200);
      const messages = await botMessages();
      const actions = await t.dataSource.query(`SELECT id FROM bot_actions ORDER BY id`);
      const again = await disconnect();
      expect(again.status).toBe(200);
      expect(again.body.conectado).toBe(false);
      expect(await botMessages()).toEqual(messages);
      expect(await t.dataSource.query(`SELECT id FROM bot_actions ORDER BY id`)).toEqual(actions);
    });

    it('o bot que sai do catálogo cancela e avisa do mesmo jeito', async () => {
      const request = await openRequest(ana, await channel());
      expect((await t.registerCatalog([entry('pesquisador', 'Pesquisador')])).status).toBe(204);
      expect((await requestRow(request.pedido)).state).toBe('cancelado');
      const [notice] = await botMessages();
      expect(notice).toMatchObject({ conversation_id: request.conversa, text: NOTICE, quoted_message_id: request.mensagem });
      expect(await actionsOf(request.pedido)).toEqual([{ type: 'aviso_desconexao', message_id: notice!.id }]);
    });

    it('a falha no meio desfaz a desconexão inteira', async () => {
      const request = await openRequest(ana, await channel());
      const requests = t.app.get(AgentRequestsService);
      const original = requests.endOpenOfBotsIn.bind(requests);
      vi.spyOn(requests, 'endOpenOfBotsIn').mockImplementation(async (...args) => {
        await original(...args);
        throw new Error('falha forçada');
      });
      expect((await disconnect()).status).toBe(500);
      const [bot] = (await t.dataSource.query(`SELECT connected FROM people WHERE id = $1`, [assistente])) as { connected: boolean }[];
      expect(bot!.connected).toBe(true);
      expect((await requestRow(request.pedido)).state).toBe('aberto');
      expect(await botMessages()).toEqual([]);
      expect(await actionsOf(request.pedido)).toEqual([]);
    });

    it('envio e desconexão juntos nunca deixam pedido aberto', async () => {
      const publico = await channel();
      for (let round = 0; round < 20; round++) {
        await t.connectAgent('assistente');
        const [sent, off] = await Promise.all([send(ana, publico, '@assistente, oi'), disconnect()]);
        expect(sent.status).toBe(201);
        expect(off.status).toBe(200);
        if (sent.body.pedidos.length === 1) {
          const pedido = sent.body.pedidos[0].id as string;
          expect((await requestRow(pedido)).state).toBe('cancelado');
          expect((await actionsOf(pedido)).map((a) => a.type)).toEqual(['aviso_desconexao']);
        } else {
          expect(sent.body.agentes_desconectados).toEqual([expect.objectContaining({ id: assistente })]);
        }
        expect(await t.dataSource.query(`SELECT id FROM agent_requests WHERE state = 'aberto'`)).toEqual([]);
      }
    });
  });

  describe('tempo real', () => {
    it('depois do commit saem agente_atualizado, os avisos e o respondendo falso, nessa ordem', async () => {
      const conns = { ana: await listen(ana), bia: await listen(bia), caio: await listen(caio) };
      const { publico, requests } = await scenario();
      expect((await disconnect()).status).toBe(200);
      const messages = await botMessages();
      const noticeOf = (pedido: { mensagem: string }) => messages.find((m) => m.quoted_message_id === pedido.mensagem)!.id;
      const [first, second, third] = requests as [(typeof requests)[0], (typeof requests)[0], (typeof requests)[0]];
      const expected = {
        ana: [first, third],
        bia: [first, second, third],
        caio: [first, second, third],
      };
      for (const [name, conn] of Object.entries(conns) as [keyof typeof expected, ClientConnection][]) {
        const mine = expected[name];
        await conn.waitFor(() => flow(conn).filter((f) => f.startsWith('falso:')).length === mine.length);
        const seen = flow(conn);
        expect(seen[0]).toBe('agente:false');
        expect(seen.slice(1, 1 + mine.length).sort()).toEqual(mine.map((r) => `mensagem:${noticeOf(r)}`).sort());
        expect(seen.slice(1 + mine.length).sort()).toEqual(mine.map((r) => `falso:${r.pedido}`).sort());
        expect(seen).toHaveLength(1 + 2 * mine.length);
      }
      // A carga do aviso: a mensagem do bot com a citação e as contagens de quem recebe.
      const event = conns.bia.events.find((e) => e.tipo === 'mensagem_criada' && e.dados.mensagem.id === noticeOf(first))!;
      expect(event.dados).toMatchObject({
        conversa_id: publico,
        mensagem: { autor: { id: assistente, bot: true }, texto: NOTICE, citacao: { id: first.mensagem }, mencoes: [] },
        // Os dois pedidos de Ana e este aviso, o primeiro do canal: o segundo aviso ainda não somou.
        contagens: { nao_lidas: 3, mencoes: 0 },
      });
      const falso = conns.bia.events.find((e) => e.tipo === 'agente_respondendo' && !e.dados.respondendo && e.dados.pedido_id === second.pedido)!;
      expect(falso.dados).toEqual({
        conversa_id: second.conversa,
        pedido_id: second.pedido,
        agente: { id: assistente, nome: 'Assistente', usuario: 'assistente' },
        respondendo: false,
      });
    });

    it('quem não participa não recebe o aviso nem o falso da conversa', async () => {
      const daviConn = await listen(davi);
      const { requests } = await scenario();
      const [first, second, third] = requests as [(typeof requests)[0], (typeof requests)[0], (typeof requests)[0]];
      expect((await disconnect()).status).toBe(200);
      await daviConn.waitFor(() => flow(daviConn).filter((f) => f.startsWith('falso:')).length === 2);
      await barrier(daviConn);
      const messages = await botMessages();
      const noticeOf = (pedido: { mensagem: string }) => messages.find((m) => m.quoted_message_id === pedido.mensagem)!.id;
      const seen = flow(daviConn);
      expect(seen).toContain(`mensagem:${noticeOf(first)}`);
      expect(seen).toContain(`mensagem:${noticeOf(third)}`);
      expect(seen).not.toContain(`mensagem:${noticeOf(second)}`);
      expect(seen).not.toContain(`falso:${second.pedido}`);
    });

    it('o vencido publica só o respondendo falso', async () => {
      const biaConn = await listen(bia);
      const request = await openRequest(ana, await channel());
      await expire(request.pedido);
      expect((await disconnect()).status).toBe(200);
      await biaConn.waitFor(() => flow(biaConn).includes(`falso:${request.pedido}`));
      await barrier(biaConn);
      expect(flow(biaConn)).toEqual(['agente:false', `falso:${request.pedido}`]);
    });

    it('sem pedido aberto sai só o agente_atualizado, e desconectar de novo não publica nada', async () => {
      const biaConn = await listen(bia);
      expect((await disconnect()).status).toBe(200);
      expect((await disconnect()).status).toBe(200);
      await barrier(biaConn);
      expect(flow(biaConn)).toEqual(['agente:false']);
    });

    it('a saída do catálogo publica os mesmos eventos', async () => {
      const biaConn = await listen(bia);
      const request = await openRequest(ana, await channel());
      expect((await t.registerCatalog([entry('pesquisador', 'Pesquisador')])).status).toBe(204);
      await biaConn.waitFor(() => flow(biaConn).includes(`falso:${request.pedido}`));
      const [notice] = await botMessages();
      expect(flow(biaConn)).toEqual(['agente:false', `mensagem:${notice!.id}`, `falso:${request.pedido}`]);
    });
  });

  describe('resposta depois da desconexão', () => {
    it('resposta depois da desconexão é pedido_encerrado e não grava nada', async () => {
      const biaConn = await listen(bia);
      const request = await openRequest(ana, await channel());
      expect((await disconnect()).status).toBe(200);
      await biaConn.waitFor(() => flow(biaConn).includes(`falso:${request.pedido}`));
      const before = flow(biaConn);
      const messages = await botMessages();
      for (const desfecho of ['respondido', 'falhou']) {
        const res = await t.botReply(request.pedido, { texto: 'Tarde demais', desfecho });
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('pedido_encerrado');
      }
      expect((await requestRow(request.pedido)).state).toBe('cancelado');
      expect(await botMessages()).toEqual(messages);
      expect((await actionsOf(request.pedido)).map((a) => a.type)).toEqual(['aviso_desconexao']);
      await barrier(biaConn);
      expect(flow(biaConn)).toEqual(before);
    });

    it('a disputa entre resposta e desconexão grava um desfecho só', async () => {
      const publico = await channel();
      for (let round = 0; round < 20; round++) {
        await t.connectAgent('assistente');
        const request = await openRequest(ana, publico);
        const [reply, off] = await Promise.all([t.botReply(request.pedido, { texto: 'Pronto', desfecho: 'respondido' }), disconnect()]);
        expect(off.status).toBe(200);
        const quoting = (await botMessages()).filter((m) => m.quoted_message_id === request.mensagem);
        expect(quoting).toHaveLength(1);
        if (reply.status === 201) {
          expect((await requestRow(request.pedido)).state).toBe('respondido');
          expect(await actionsOf(request.pedido)).toEqual([{ type: 'resposta', message_id: reply.body.id }]);
        } else {
          expect(reply.status).toBe(409);
          expect(reply.body.error.code).toBe('pedido_encerrado');
          expect((await requestRow(request.pedido)).state).toBe('cancelado');
          expect(await actionsOf(request.pedido)).toEqual([{ type: 'aviso_desconexao', message_id: quoting[0]!.id }]);
        }
      }
    });
  });

  describe('impasses', () => {
    /** Uma porta que o teste abre: a transação parada nela segura as travas que já tomou. */
    const gate = () => {
      let open!: () => void;
      const opened = new Promise<void>((resolve) => (open = resolve));
      let enter!: () => void;
      const entered = new Promise<void>((resolve) => (enter = resolve));
      return { open, opened, enter, entered };
    };
    /** Espera alguma sessão do banco de testes parar numa trava: a outra transação chegou ao ponto da disputa. */
    const someoneWaitsForLock = async () => {
      for (let i = 0; i < 300; i++) {
        const [row] = (await t.dataSource.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        )) as { n: number }[];
        if (row!.n > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('Nenhuma transação esperou por trava');
    };

    it('resposta e saída do catálogo juntas terminam sem impasse', async () => {
      const requests = t.app.get(AgentRequestsService);
      const original = requests.closeIn.bind(requests);
      let current = gate();
      // A resposta para depois de fechar o pedido, com a linha dele travada, antes de gravar a mensagem do bot.
      vi.spyOn(requests, 'closeIn').mockImplementation(async (...args) => {
        const outcome = await original(...args);
        current.enter();
        await current.opened;
        return outcome;
      });
      const publico = await channel();
      for (let round = 0; round < 3; round++) {
        current = gate();
        expect((await t.registerCatalog([entry('assistente', 'Assistente'), entry('pesquisador', 'Pesquisador')])).status).toBe(204);
        await t.connectAgent('assistente');
        const request = await openRequest(ana, publico);
        const reply = Promise.resolve(t.botReply(request.pedido, { texto: 'Pronto', desfecho: 'respondido' }));
        await current.entered;
        const catalog = Promise.resolve(t.registerCatalog([entry('pesquisador', 'Pesquisador')]));
        await someoneWaitsForLock();
        current.open();
        const [replied, registered] = await Promise.all([reply, catalog]);
        expect(replied.status).toBe(201);
        expect(registered.status).toBe(204);
        expect((await requestRow(request.pedido)).state).toBe('respondido');
        expect((await actionsOf(request.pedido)).map((a) => a.type)).toEqual(['resposta']);
      }
    });

    it('apagar a mensagem de um dos pedidos durante a desconexão termina sem impasse', async () => {
      const messages = t.app.get(MessagesService) as unknown as { discountCounts: (...args: unknown[]) => Promise<unknown> };
      const original = messages.discountCounts.bind(messages);
      let current = gate();
      // A exclusão para com a mensagem travada, antes de descontar os contadores da conversa.
      vi.spyOn(messages, 'discountCounts').mockImplementation(async (...args) => {
        current.enter();
        await current.opened;
        return original(...args);
      });
      const publico = await channel();
      for (let round = 0; round < 3; round++) {
        current = gate();
        await t.connectAgent('assistente');
        const first = await openRequest(ana, publico);
        const second = await openRequest(ana, publico);
        const removal = Promise.resolve(as(t, ana.sid).delete(`/v1/conversas/${publico}/mensagens/${second.mensagem}`));
        await current.entered;
        const off = Promise.resolve(disconnect());
        await someoneWaitsForLock();
        current.open();
        const [removed, disconnected] = await Promise.all([removal, off]);
        expect(removed.status).toBe(200);
        expect(disconnected.status).toBe(200);
        for (const request of [first, second]) {
          expect((await requestRow(request.pedido)).state).toBe('cancelado');
          expect((await actionsOf(request.pedido)).map((a) => a.type)).toEqual(['aviso_desconexao']);
        }
      }
    });
  });
});
