import { PersonEntity } from '../src/database/entities/person.entity.js';
import { EventPublisher } from '../src/realtime/event-publisher.service.js';
import { as, signUp } from './support/http.js';
import { createTestApp, type CatalogEntryInput, type ClientConnection, type TestApp } from './support/test-app.js';

type Person = Awaited<ReturnType<typeof signUp>>;

const ASSISTENTE: CatalogEntryInput = {
  id: 'assistente',
  nome: 'Assistente',
  usuario: 'assistente',
  descricao: 'Assistente de IA do workspace.',
};

describe('agente_atualizado em tempo real (e2e Socket.IO)', () => {
  let t: TestApp;
  let ana: Person;
  let bia: Person;
  let caio: Person;
  let assistente: string;
  let botEvents: string[];

  beforeEach(async () => {
    t = await createTestApp();
    ana = await signUp(t, 'ana@empresa.com', 'Ana', '10.0.0.1');
    bia = await signUp(t, 'bia@empresa.com', 'Bia', '10.0.0.2');
    caio = await signUp(t, 'caio@empresa.com', 'Caio', '10.0.0.3');
    await t.dataSource.getRepository(PersonEntity).update({ id: ana.id }, { isAdmin: true });
    expect((await t.registerCatalog([ASSISTENTE])).status).toBe(204);
    assistente = ((await t.dataSource.query(`SELECT id FROM people WHERE agent_id = 'assistente'`)) as { id: string }[])[0]!.id;
    // O bot não tem sessão nem conexão: o que importa é que nenhum evento seja publicado para a pessoa dele.
    botEvents = [];
    const publisher = t.app.get(EventPublisher);
    const publish = publisher.publish.bind(publisher);
    publisher.publish = (personId, draft) => {
      if (personId === assistente) botEvents.push(draft.tipo);
      return publish(personId, draft);
    };
  });
  afterEach(() => t.close());

  const connectAll = async (people: Person[]) => {
    const tabs: ClientConnection[] = [];
    for (const person of people) tabs.push(await t.connect({ cookie: person.sid }));
    await Promise.all(tabs.map((tab) => tab.waitFor(() => tab.ready.length === 1)));
    return tabs;
  };
  const connection = (conectado: boolean) => as(t, ana.sid).put(`/v1/agentes/${assistente}/conexao`, { conectado });
  const agentEvents = (tab: ClientConnection) => tab.events.filter((event) => event.tipo === 'agente_atualizado');

  it('conectar publica agente_atualizado para todos os membros', async () => {
    const tabs = await connectAll([ana, bia, caio]);
    expect((await connection(true)).status).toBe(200);
    for (const tab of tabs) {
      await tab.waitFor(() => agentEvents(tab).length === 1);
      expect(agentEvents(tab)[0]!.dados).toEqual({ id: assistente, nome: 'Assistente', usuario: 'assistente', conectado: true });
    }
    expect(botEvents).toEqual([]);
  });

  it('o mesmo estado não publica', async () => {
    const [tab] = await connectAll([bia]);
    expect((await connection(true)).status).toBe(200);
    expect((await connection(true)).status).toBe(200);
    expect((await connection(false)).status).toBe(200);
    await tab!.waitFor(() => agentEvents(tab!).length >= 2);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(agentEvents(tab!).map((event) => event.dados.conectado)).toEqual([true, false]);
  });

  it('quem estava fora recebe na reposição', async () => {
    const [tab] = await connectAll([bia]);
    expect((await connection(true)).status).toBe(200);
    await tab!.waitFor(() => agentEvents(tab!).length === 1);
    const since = tab!.events.at(-1)!.id;
    tab!.socket.disconnect();
    expect((await connection(false)).status).toBe(200);
    const back = await t.connect({ cookie: bia.sid, lastEvent: since });
    await back.waitFor(() => agentEvents(back).length === 1);
    expect(agentEvents(back)[0]!.dados).toEqual({ id: assistente, nome: 'Assistente', usuario: 'assistente', conectado: false });
  });

  it('agente conectado que sai do catálogo publica a desconexão', async () => {
    expect((await connection(true)).status).toBe(200);
    const [tab] = await connectAll([bia]);
    expect((await t.registerCatalog([])).status).toBe(204);
    await tab!.waitFor(() => agentEvents(tab!).length === 1);
    expect(agentEvents(tab!)[0]!.dados).toEqual({ id: assistente, nome: 'Assistente', usuario: 'assistente', conectado: false });
    expect((await t.registerCatalog([])).status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(agentEvents(tab!)).toHaveLength(1);
    expect(botEvents).toEqual([]);
  });

  it('agente desconectado que sai do catálogo não publica', async () => {
    const [tab] = await connectAll([bia]);
    expect((await t.registerCatalog([])).status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(agentEvents(tab!)).toEqual([]);
  });
});
