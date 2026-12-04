import type { Notification } from 'chat-events';
import { v7 as uuidv7 } from 'uuid';
import { NOTIFICATIONS_PER_PAGE } from '../src/config/values.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

describe('Notificações em Atividade (e2e HTTP)', () => {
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

  const send = async (person: Person, conversation: string, texto: string, extra: object = {}) => {
    const res = await as(t, person.sid).post(`/v1/conversas/${conversation}/mensagens`, { texto, ...extra });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const list = async (person: Person, query = '') => {
    const res = await as(t, person.sid).get(`/v1/notificacoes${query}`);
    expect(res.status).toBe(200);
    return res.body as { notificacoes: Notification[]; tem_mais: boolean };
  };

  it('a menção em canal avisa só quem foi mencionado, uma vez, e nunca o autor', async () => {
    const message = await send(ana, geral, 'oi @bia e @bia, aqui é @ana');
    await send(ana, geral, 'sem menção');
    const [only, ...rest] = (await list(bia)).notificacoes;
    expect(rest).toEqual([]);
    expect(only).toEqual({
      id: expect.any(String),
      tipo: 'mensagem',
      mencao: true,
      direta: false,
      conversa: { id: geral, tipo: 'canal_publico', nome: 'geral' },
      mensagem_id: message,
      autor: { id: ana.id, nome: 'Ana', usuario: 'ana', emoji: null },
      trecho: 'oi @bia e @bia, aqui é @ana',
      criada_em: expect.any(String),
      lida: false,
    });
    expect((await list(ana)).notificacoes).toEqual([]);
    expect((await list(caio)).notificacoes).toEqual([]);
  });

  it('a mensagem direta avisa o outro; com menção, é uma só e aparece em Menções e em Mensagens diretas', async () => {
    await send(ana, direta, 'primeira');
    await send(ana, direta, 'segunda @bia');
    const all = (await list(bia)).notificacoes;
    expect(all.map((n) => [n.trecho, n.mencao, n.direta])).toEqual([
      ['segunda @bia', true, true],
      ['primeira', false, true],
    ]);
    expect(all[0]!.conversa).toEqual({ id: direta, tipo: 'direta', nome: 'Ana' });
    expect((await list(bia, '?aba=mencoes')).notificacoes.map((n) => n.id)).toEqual([all[0]!.id]);
    expect((await list(bia, '?aba=diretas')).notificacoes.map((n) => n.id)).toEqual(all.map((n) => n.id));
    expect((await list(caio)).notificacoes).toEqual([]);
  });

  it('quem não participa do canal privado não é avisado, e o reenvio não duplica', async () => {
    const privado = (await as(t, ana.sid).post('/v1/conversas/canais', { nome: 'time', tipo: 'privado' })).body.id as string;
    await as(t, ana.sid).post(`/v1/conversas/${privado}/participantes`, { membros_ids: [bia.id] });
    const envio_id = uuidv7();
    await send(ana, privado, '@bia e @caio', { envio_id });
    await send(ana, privado, '@bia e @caio', { envio_id });
    expect((await list(bia)).notificacoes).toHaveLength(1);
    expect((await list(caio)).notificacoes).toEqual([]);
  });

  it('corta o trecho no tamanho da citação', async () => {
    await send(ana, direta, `${'a'.repeat(139)}🎧 resto`);
    expect((await list(bia)).notificacoes[0]!.trecho).toBe(`${'a'.repeat(139)}🎧…`);
  });

  it('pagina pela âncora, da mais recente à mais antiga, sem repetir nem pular', async () => {
    const total = NOTIFICATIONS_PER_PAGE + 2;
    for (let i = 0; i < total; i++) await send(ana, direta, `m${i}`);
    const first = await list(bia);
    expect(first.notificacoes).toHaveLength(NOTIFICATIONS_PER_PAGE);
    expect(first.tem_mais).toBe(true);
    // Uma que chega entre as páginas não desloca a seguinte.
    await send(ana, direta, 'nova');
    const second = await list(bia, `?antes=${first.notificacoes.at(-1)!.id}`);
    expect(second.tem_mais).toBe(false);
    expect([...first.notificacoes, ...second.notificacoes].map((n) => n.trecho)).toEqual(
      Array.from({ length: total }, (_, i) => `m${total - 1 - i}`),
    );
  });

  it('recusa sem sessão, aba desconhecida e âncora que não é de quem pede', async () => {
    await send(ana, direta, 'oi');
    const id = (await list(bia)).notificacoes[0]!.id;
    expect((await as(t, undefined).get('/v1/notificacoes')).status).toBe(401);
    for (const [person, query] of [
      [bia, '?aba=tarefas'],
      [bia, '?antes=nao-e-uuid'],
      [caio, `?antes=${id}`],
      [bia, `?antes=${uuidv7()}`],
    ] as const) {
      const res = await as(t, person.sid).get(`/v1/notificacoes${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe('dados_invalidos');
    }
  });
});
