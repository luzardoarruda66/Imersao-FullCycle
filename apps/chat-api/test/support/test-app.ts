import { PasswordHasher } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { io, type Socket } from 'socket.io-client';
import type { Redis } from 'ioredis';
import { REDIS } from '../../src/realtime/redis.module.js';
import request from 'supertest';
import { AWAY_WAIT } from '../../src/presence/presence.service.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PeopleService } from '../../src/accounts/people.service.js';
import type { PersonEntity } from '../../src/database/entities/person.entity.js';
import { Clock } from '../../src/clock.js';
import { SESSION_COOKIE_NAME } from '../../src/config/values.js';

export class TestClock extends Clock {
  private current = Date.now();
  now() {
    return this.current;
  }
  advance(ms: number) {
    this.current += ms;
  }
}

export interface TestApp {
  app: INestApplication;
  clock: TestClock;
  people: PeopleService;
  /** Cria uma pessoa com @usuário: o informado ou, sem ele, a parte do e-mail antes do `@`. A senha padrão é `PASSWORD`. */
  createPerson: (input: { email: string; name: string; password?: string; username?: string }) => Promise<PersonEntity>;
  dataSource: DataSource;
  http: () => ReturnType<typeof request>;
  redis: Redis;
  /** Espera o cliente do Redis voltar a responder depois de `redis.connect()`. */
  waitRedis: () => Promise<void>;
  /** Põe a app para escutar de verdade e devolve um cliente Socket.IO conectado (ou recusado) com o cookie dado. */
  connect: (options?: ConnectOptions) => Promise<ClientConnection>;
  /** Registra o catálogo de agentes como o Serviço de agentes, com o Bearer do `BOT_TOKEN` (ou o token dado). */
  registerCatalog: (agentes: CatalogEntryInput[], token?: string) => ReturnType<ReturnType<typeof request>['put']>;
  /** Liga ou desliga a conexão do bot do @usuário dado direto no banco e devolve o id da linha do bot. */
  connectAgent: (usuario: string, connected?: boolean) => Promise<string>;
  /** Grava a resposta do bot ao pedido, com o Bearer do `BOT_TOKEN` (ou o token dado; `null` omite o cabeçalho). */
  botReply: (id: string, body: unknown, token?: string | null) => ReturnType<ReturnType<typeof request>['post']>;
  close: () => Promise<void>;
}

export interface CatalogEntryInput {
  id: string;
  nome: string;
  usuario: string;
  descricao: string;
}

export interface ConnectOptions {
  cookie?: string;
  /** `undefined` usa a origem do produto; `null` omite o cabeçalho. */
  origin?: string | null;
  lastEvent?: string;
}

/** O que o cliente recebeu, na ordem, e como esperar por mais. */
export interface ClientConnection {
  socket: Socket;
  // Os dados variam por tipo de evento; o teste que os lê conhece o tipo.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  events: { id: string; tipo: string; dados: any; momento: string }[];
  /** As mudanças de presença, à parte: toda conexão aberta nos testes gera uma, e elas não contam como evento de domínio. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  presence: { id: string; tipo: string; dados: any; momento: string }[];
  ready: { ultimo_evento: string | null }[];
  lost: number;
  /** O motivo do fechamento pelo servidor, quando houve. */
  disconnectReason?: string;
  refusal?: { code: string; message: string };
  waitFor: (predicate: () => boolean, timeoutMs?: number) => Promise<void>;
  close: () => void;
}

export const PASSWORD = 'Senha-Certa1';

export async function createTestApp({ awayWaitMs }: { awayWaitMs?: number } = {}): Promise<TestApp> {
  const clock = new TestClock();
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (awayWaitMs !== undefined) builder.overrideProvider(AWAY_WAIT).useValue(awayWaitMs);
  const moduleRef = await builder
    .overrideProvider(Clock)
    .useValue(clock)
    // Custo baixo do scrypt, senão a suíte fica lenta (.claude/rules/nestjs.md).
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  const dataSource = app.get(DataSource);
  await dataSource.query('TRUNCATE people, sessions, login_attempts, conversations, conversation_participants, messages CASCADE');
  const redis = app.get<Redis>(REDIS);
  await redis.flushdb();
  const clients: Socket[] = [];
  let url: string | undefined;
  const connect = async (options: ConnectOptions = {}) => {
    if (!url) {
      await app.listen(0, '127.0.0.1');
      url = await app.getUrl();
    }
    const origin = options.origin === undefined ? 'http://localhost:3000' : options.origin;
    const socket = io(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: { ...(options.cookie ? { cookie: options.cookie } : {}), ...(origin ? { origin } : {}) },
      auth: options.lastEvent === undefined ? {} : { ultimo_evento: options.lastEvent },
    });
    clients.push(socket);
    const conn: ClientConnection = {
      socket,
      events: [],
      presence: [],
      ready: [],
      lost: 0,
      waitFor: async (predicate, timeoutMs = 8000) => {
        const deadline = Date.now() + timeoutMs;
        while (!predicate()) {
          if (Date.now() > deadline) throw new Error('Tempo esgotado esperando o cliente');
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      },
      close: () => socket.close(),
    };
    socket.on('evento', (event) => (event.tipo === 'presenca_alterada' ? conn.presence : conn.events).push(event));
    socket.on('pronto', (message) => conn.ready.push(message));
    socket.on('perdido', () => conn.lost++);
    socket.on('disconnect', (reason) => (conn.disconnectReason = reason));
    socket.on('connect_error', (error: Error & { data?: { code: string; message: string } }) => {
      conn.refusal = error.data ?? { code: error.message, message: error.message };
    });
    await new Promise<void>((resolve) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', () => resolve());
    });
    return conn;
  };
  return {
    redis,
    waitRedis: async () => {
      for (let i = 0; i < 100; i++) {
        try {
          await redis.ping();
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }
    },
    connect,
    registerCatalog: (agentes, token = process.env.BOT_TOKEN!) =>
      request(app.getHttpServer()).put('/v1/bot/catalogo').set('Authorization', `Bearer ${token}`).send({ agentes }),
    connectAgent: async (usuario, connected = true) => {
      const [rows] = (await dataSource.query(`UPDATE people SET connected = $2 WHERE username = $1 AND type = 'bot' RETURNING id`, [usuario, connected])) as [
        { id: string }[],
        number,
      ];
      return rows[0]!.id;
    },
    botReply: (id, body, token = process.env.BOT_TOKEN!) => {
      const call = request(app.getHttpServer()).post(`/v1/bot/pedidos/${id}/resposta`);
      return (token === null ? call : call.set('Authorization', `Bearer ${token}`)).send(body as object);
    },
    app,
    clock,
    people: app.get(PeopleService),
    createPerson: ({ email, name, password = PASSWORD, username = email.split('@')[0]! }) =>
      app.get(PeopleService).create({ email, username, name, password }),
    dataSource,
    http: () => request(app.getHttpServer()),
    close: async () => {
      for (const client of clients) client.close();
      await app.close();
    },
  };
}

/** O valor `sid=...` do cookie de um `Set-Cookie`, pronto para o cabeçalho `Cookie`. */
export function sidFrom(response: { headers: Record<string, unknown> }): string | undefined {
  const raw = response.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const header = list.find((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`));
  const pair = header?.split(';')[0];
  return pair && pair !== `${SESSION_COOKIE_NAME}=` ? pair : undefined;
}
