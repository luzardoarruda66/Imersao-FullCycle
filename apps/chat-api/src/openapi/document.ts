import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  AGENT_DESCRIPTION_MAX,
  CATALOG_MAX,
  JOB_TITLE_MAX,
  MESSAGE_TEXT_MAX,
  PERSON_NAME_MAX,
  PHONE_MAX,
  STATUS_EMOJIS,
  STATUS_TEXT_MAX,
} from '../config/values.js';
import { USERNAME_FORMAT } from '../accounts/username-rule.js';
import { REFUSAL_REASONS } from '../database/entities/agent-request.entity.js';
import { BOT_REPLY_OUTCOMES } from '../conversations/bot-replies.schemas.js';
import { ERROR_CODES } from '../errors/app-error.js';

/** Gerado depois de `setGlobalPrefix`, senão os `paths` saem sem o `/v1`. */
export function buildOpenApiDocument(app: INestApplication) {
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('API do chat').setVersion('1').addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'opaque', description: 'BOT_TOKEN do Serviço de agentes' }, 'bot').build());
  document.components ??= {};
  document.components.schemas = {
    ...document.components.schemas,
    ErroCodigo: { type: 'string', enum: [...ERROR_CODES] },
    Erro: {
      type: 'object',
      required: ['error'],
      properties: {
        error: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: { $ref: '#/components/schemas/ErroCodigo' },
            message: { type: 'string' },
            details: {},
          },
        },
      },
    },
    Membro: {
      type: 'object',
      required: ['id', 'email', 'nome', 'administrador', 'permissao_dados'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        email: { type: 'string' },
        nome: { type: 'string' },
        administrador: { type: 'boolean' },
        permissao_dados: { type: 'boolean' },
      },
    },
    Perfil: {
      type: 'object',
      required: ['id', 'nome', 'usuario', 'cargo', 'telefone', 'emoji', 'status', 'presenca'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        nome: { type: 'string' },
        usuario: { type: 'string' },
        cargo: { type: 'string', nullable: true },
        telefone: { type: 'string', nullable: true },
        emoji: { type: 'string', nullable: true, enum: [...STATUS_EMOJIS, null] },
        status: { type: 'string', nullable: true },
        presenca: { type: 'string', enum: ['online', 'ausente'] },
      },
    },
    Agente: {
      type: 'object',
      required: ['id', 'nome', 'usuario', 'descricao', 'conectado'],
      properties: {
        id: { type: 'string', format: 'uuid', description: 'O id da linha do bot' },
        nome: { type: 'string' },
        usuario: { type: 'string' },
        descricao: { type: 'string' },
        conectado: { type: 'boolean' },
      },
    },
    Administrador: {
      type: 'object',
      required: ['id', 'nome', 'usuario', 'cargo', 'presenca'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        nome: { type: 'string' },
        usuario: { type: 'string' },
        cargo: { type: 'string', nullable: true },
        presenca: { type: 'string', enum: ['online', 'ausente'] },
      },
    },
    Mencionavel: {
      type: 'object',
      required: ['id', 'nome', 'usuario', 'tipo', 'cargo'],
      properties: {
        id: { type: 'string', format: 'uuid', description: 'O id da pessoa ou da linha do bot' },
        nome: { type: 'string' },
        usuario: { type: 'string' },
        tipo: { type: 'string', enum: ['pessoa', 'agente'] },
        cargo: { type: 'string', nullable: true, description: 'O cargo da pessoa; sempre nulo no agente' },
      },
    },
    MembroComPerfil: {
      allOf: [
        { $ref: '#/components/schemas/Membro' },
        {
          type: 'object',
          required: ['perfil', 'ausente_manual'],
          properties: { perfil: { $ref: '#/components/schemas/Perfil' }, ausente_manual: { type: 'boolean' } },
        },
      ],
    },
  };
  const error = (description: string) => ({
    description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Erro' } } },
  });
  const member = { description: 'O membro', content: { 'application/json': { schema: { $ref: '#/components/schemas/Membro' } } } };
  const paths = document.paths;
  const set = (path: string, method: string, responses: Record<string, unknown>, body?: object) => {
    const op = (paths[path] as Record<string, any>)[method];
    op.responses = responses;
    if (body) op.requestBody = { required: true, content: { 'application/json': { schema: body } } };
  };
  set('/v1/sessoes', 'post', { 201: member, 400: error('dados_invalidos'), 401: error('credenciais_invalidas'), 429: error('tentativas_demais (details.segundos_restantes)') }, {
    type: 'object',
    required: ['email', 'senha'],
    properties: { email: { type: 'string' }, senha: { type: 'string' } },
  });
  set('/v1/sessoes/atual', 'delete', { 204: { description: 'Sessão apagada; Set-Cookie expira o cookie' }, 401: error('sessao_invalida') });
  const profile = { description: 'O Perfil', content: { 'application/json': { schema: { $ref: '#/components/schemas/Perfil' } } } };
  set('/v1/eu', 'get', {
    200: { description: 'O membro, com o próprio Perfil', content: { 'application/json': { schema: { $ref: '#/components/schemas/MembroComPerfil' } } } },
    401: error('sessao_invalida'),
  });
  set('/v1/eu/perfil', 'put', { 200: profile, 400: error('dados_invalidos'), 401: error('sessao_invalida') }, {
    type: 'object',
    required: ['nome'],
    properties: {
      nome: { type: 'string', maxLength: PERSON_NAME_MAX },
      cargo: { type: 'string', maxLength: JOB_TITLE_MAX },
      telefone: { type: 'string', maxLength: PHONE_MAX },
      emoji: { type: 'string', enum: ['', ...STATUS_EMOJIS] },
      status: { type: 'string', maxLength: STATUS_TEXT_MAX },
    },
  });
  set('/v1/eu/presenca', 'put', {
    200: {
      description: 'A marca e a presença que resulta dela',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['ausente_manual', 'presenca'],
            properties: { ausente_manual: { type: 'boolean' }, presenca: { type: 'string', enum: ['online', 'ausente'] } },
          },
        },
      },
    },
    400: error('dados_invalidos'),
    401: error('sessao_invalida'),
  }, { type: 'object', required: ['ausente'], properties: { ausente: { type: 'boolean' } } });
  set('/v1/eu/senha', 'put', { 204: { description: 'Senha trocada' }, 400: error('dados_invalidos'), 401: error('sessao_invalida'), 422: error('senha_atual_incorreta ou senha_fraca (details.regras_faltando)') }, {
    type: 'object',
    required: ['senha_atual', 'nova_senha'],
    properties: { senha_atual: { type: 'string' }, nova_senha: { type: 'string' } },
  });
  const usernameFormat = { type: 'string', pattern: USERNAME_FORMAT.source };
  set('/v1/bot/catalogo', 'put', {
    204: { description: 'Catálogo registrado' },
    400: error('dados_invalidos (details.campos: id ou @ repetido, @ de um membro ou de um bot de outro agente)'),
    401: error('credencial_invalida'),
  }, {
    type: 'object',
    required: ['agentes'],
    properties: {
      agentes: {
        type: 'array',
        maxItems: CATALOG_MAX,
        items: {
          type: 'object',
          required: ['id', 'nome', 'usuario', 'descricao'],
          properties: {
            id: usernameFormat,
            nome: { type: 'string', minLength: 1, maxLength: PERSON_NAME_MAX },
            usuario: { ...usernameFormat, description: 'O @usuário; normalizado para minúsculas, sem `@` inicial' },
            descricao: { type: 'string', minLength: 1, maxLength: AGENT_DESCRIPTION_MAX },
          },
        },
      },
    },
  });
  set('/v1/agentes', 'get', {
    200: {
      description: 'Os agentes do catálogo e os administradores, cada lista por nome',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['agentes', 'administradores'],
            properties: {
              agentes: { type: 'array', items: { $ref: '#/components/schemas/Agente' } },
              administradores: { type: 'array', items: { $ref: '#/components/schemas/Administrador' } },
            },
          },
        },
      },
    },
    401: error('sessao_invalida'),
  });
  set('/v1/agentes/{id}/conexao', 'put', {
    200: { description: 'O agente no estado pedido (também quando já estava nele)', content: { 'application/json': { schema: { $ref: '#/components/schemas/Agente' } } } },
    400: error('dados_invalidos'),
    401: error('sessao_invalida'),
    403: error('somente_administrador'),
    404: error('agente_inexistente (id que não existe, não é UUID, é de um membro ou de um agente fora do catálogo)'),
  }, { type: 'object', required: ['conectado'], additionalProperties: false, properties: { conectado: { type: 'boolean' } } });
  const agentRef = {
    id: { type: 'string', format: 'uuid', description: 'O id da linha do bot' },
    nome: { type: 'string' },
    usuario: { type: 'string' },
  };
  set('/v1/conversas/{id}', 'get', {
    200: {
      description: 'A conversa; o canal privado traz os participantes, e toda conversa os agentes que respondem nela',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['id', 'tipo', 'nome', 'agentes_respondendo'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              tipo: { type: 'string', enum: ['canal_publico', 'canal_privado', 'direta'] },
              nome: { type: 'string', description: 'O nome do canal; na conversa direta, o nome da outra pessoa' },
              pessoa_id: { type: 'string', format: 'uuid', description: 'Só na conversa direta: a outra pessoa' },
              emoji: { type: 'string', nullable: true, description: 'Só na conversa direta: o emoji de status da outra pessoa' },
              presenca: { type: 'string', enum: ['online', 'ausente'], description: 'Só na conversa direta: a presença da outra pessoa' },
              participantes: {
                type: 'array',
                description: 'Só no canal privado',
                items: { type: 'object', required: ['id', 'nome'], properties: { id: { type: 'string', format: 'uuid' }, nome: { type: 'string' } } },
              },
              agentes_respondendo: {
                type: 'array',
                description: 'Os pedidos abertos e dentro da validade, do mais antigo ao mais novo; vazia quando nenhum agente responde. Os vencidos são gravados `expirado` antes da leitura',
                items: {
                  type: 'object',
                  required: ['pedido_id', 'agente'],
                  properties: {
                    pedido_id: { type: 'string', format: 'uuid', description: 'O identificador de pedido' },
                    agente: { type: 'object', required: ['id', 'nome', 'usuario'], properties: agentRef },
                  },
                },
              },
            },
          },
        },
      },
    },
    401: error('sessao_invalida'),
    404: error('conversa_inexistente'),
  });
  set('/v1/conversas/{id}/mensagens', 'post', {
    201: {
      description: 'A mensagem gravada (com `mencoes[].bot` no bot), com os pedidos abertos e os agentes desconectados mencionados, na ordem do texto; no reenvio com um `envio_id` já usado, só os pedidos da mensagem ainda abertos, e a lista de agentes vazia',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            additionalProperties: true,
            required: ['id', 'pedidos', 'agentes_desconectados'],
            properties: {
              pedidos: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['id', 'agente'],
                  properties: {
                    id: { type: 'string', format: 'uuid', description: 'O identificador de pedido' },
                    agente: {
                      type: 'object',
                      required: ['id', 'nome', 'usuario', 'catalogo_id'],
                      properties: { ...agentRef, catalogo_id: { type: 'string', description: 'O id do agente no catálogo' } },
                    },
                  },
                },
              },
              agentes_desconectados: {
                type: 'array',
                description: 'Bots do catálogo desconectados mencionados, sem repetição; sem os fora do catálogo',
                items: { type: 'object', required: ['id', 'nome', 'usuario'], properties: agentRef },
              },
            },
          },
        },
      },
    },
    400: error('dados_invalidos'),
    401: error('sessao_invalida'),
    404: error('conversa_inexistente'),
  });
  set('/v1/conversas/{id}/mencionaveis', 'get', {
    200: {
      description: 'Os participantes (menos quem pede) e os agentes conectados do catálogo, por nome, dentro do limite da busca',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['pessoas'],
            properties: { pessoas: { type: 'array', items: { $ref: '#/components/schemas/Mencionavel' } } },
          },
        },
      },
    },
    400: error('dados_invalidos'),
    401: error('sessao_invalida'),
    404: error('conversa_inexistente'),
  });
  set('/v1/pedidos/{id}/recusa', 'post', {
    204: { description: 'Pedido recusado' },
    400: error('dados_invalidos'),
    401: error('sessao_invalida'),
    404: error('pedido_inexistente (id que não existe, não é UUID ou é de um pedido de outra pessoa)'),
    409: error('pedido_encerrado (já fechado, ou vencido, que a consulta grava como expirado)'),
  }, { type: 'object', required: ['motivo'], additionalProperties: false, properties: { motivo: { type: 'string', enum: [...REFUSAL_REASONS] } } });
  set('/v1/bot/pedidos/{id}/resposta', 'post', {
    201: {
      description: 'A mensagem do bot (`ChatMessage` do `chat-events`), com `autor.bot` e a `citacao` da mensagem do pedido, sem menções; a repetição devolve a mesma mensagem',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            additionalProperties: true,
            required: ['id', 'conversa_id', 'autor', 'texto', 'criada_em', 'mencoes', 'citacao'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              conversa_id: { type: 'string', format: 'uuid' },
              autor: {
                type: 'object',
                additionalProperties: true,
                required: ['id', 'nome', 'usuario', 'bot'],
                properties: { ...agentRef, bot: { type: 'boolean', enum: [true] } },
              },
              texto: { type: 'string' },
              criada_em: { type: 'string', format: 'date-time' },
              mencoes: { type: 'array', maxItems: 0, items: {} },
              citacao: { type: 'object', additionalProperties: true, description: 'A mensagem do pedido; `apagada` quando ela foi apagada' },
            },
          },
        },
      },
    },
    400: error('dados_invalidos'),
    401: error('credencial_invalida'),
    404: error('pedido_inexistente (id que não existe ou não é UUID)'),
    409: error('pedido_encerrado (fechado por outra transição, ou vencido, que a consulta grava como expirado)'),
  }, {
    type: 'object',
    required: ['texto', 'desfecho'],
    additionalProperties: false,
    properties: {
      texto: { type: 'string', minLength: 1, maxLength: MESSAGE_TEXT_MAX, description: 'Aparado antes de conferir o tamanho' },
      desfecho: { type: 'string', enum: [...BOT_REPLY_OUTCOMES] },
    },
  });
  return document;
}
