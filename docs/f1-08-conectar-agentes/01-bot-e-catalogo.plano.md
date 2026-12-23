# Plano da F08-T01: Bot e catálogo

Tarefa: [issue #142](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/142) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** teste HTTP

**Cenário:** Dado um workspace com membros e o bot do `@assistente` registrado pelo catálogo, quando um membro busca pessoas, abre o Perfil do bot, lista os membros, abre conversa direta ou convida o bot para um canal privado, envia mensagem num canal público e conecta-se ao tempo real, então o bot não aparece na busca nem na lista de membros, o Perfil dele responde `pessoa_inexistente`, a conversa direta responde `nao_encontrado`, o convite responde `dados_invalidos`, a mensagem não cria estado de leitura, contador nem notificação para o bot, e nenhum evento de presença ou de Perfil é destinado a ele. Dado o mesmo bot, quando a operação roda `contas criar` ou `contas definir-usuario` com o @ `assistente`, então o comando recusa com "O @assistente já está em uso.". Dado o Banco do chat migrado, quando se grava um membro sem e-mail ou um bot com e-mail, então o banco recusa pela restrição `people_shape_check`.

**Teste previsto:** e2e da API, `test/bots.e2e-spec.ts`, "bot fica fora da busca, do Perfil, dos membros, da conversa direta e do convite", "mensagem em canal público não conta nem notifica o bot", "presença e Perfil não são publicados para o bot", "contas não cria nem renomeia membro com o @ de um agente" e "o banco recusa membro sem e-mail e bot com e-mail".

### CA2

**Marca:** teste HTTP

**Cenário:** Dado a API do chat com o `BOT_TOKEN`, quando `PUT /v1/bot/catalogo` chega sem `Authorization`, com um Bearer errado ou só com o cookie de sessão de um membro, então responde `credencial_invalida` (401) e nada é gravado; quando uma rota de sessão (`GET /v1/eu`) chega só com o Bearer do bot, então responde `sessao_invalida` (401).

**Teste previsto:** e2e da API, `test/bots.e2e-spec.ts`, "rota de bot recusa sem token, com token errado e com sessão" e "token de bot não abre rota de sessão".

### CA3

**Marca:** teste HTTP

**Cenário:** Dado o catálogo com o `@assistente`, quando o Serviço de agentes o registra pela primeira vez, então nasce uma linha de bot desconectada com nome, @ e descrição. Quando registra de novo com outro nome e outra descrição, a mesma linha muda, sem mudar `conectado`. Quando registra o mesmo catálogo outra vez, nenhuma linha muda (`updated_at` igual). Quando registra um catálogo sem ele, o bot ganha a marca "fora do catálogo" e `conectado` falso; quando ele volta, perde a marca e continua desconectado. Quando o catálogo traz o @ de um membro, o @ de um bot de outro agente, um id ou @ repetido ou fora do formato, responde `dados_invalidos` (400) e nada muda.

**Teste previsto:** e2e da API, `test/bots.e2e-spec.ts`, "registro cria o bot desconectado", "registro atualiza nome e descrição sem mudar a conexão", "o mesmo catálogo de novo não muda nada", "agente fora do catálogo e de volta" e "catálogo inválido não grava nada".

### CA4

**Marca:** teste de integração

**Cenário:** Dado o Serviço de agentes com as variáveis novas, quando ele sobe, então manda `PUT /v1/bot/catalogo` com o Bearer do `BOT_TOKEN` e o catálogo do `@assistente` (id `assistente`, nome "Assistente", @ `assistente` e a descrição da spec); enquanto a API do chat falha, tenta de novo com espera crescente, e `GET /health` responde 503 até o registro dar certo e 200 depois. Dado `MODEL=teste/eco` fora de `AGENTS_ENV=test`, ou um modelo real sem `MODEL_API_KEY`, quando ele sobe, então a subida falha com o nome da variável; a chave nunca aparece no `repr` do `Settings`.

**Teste previsto:** pytest, `tests/test_registration.py`, "registra o catálogo na subida e só então fica pronto" e "tenta de novo com espera crescente"; `tests/test_chat_api.py`, "envia o catálogo com o Bearer e o tempo limite" e "erro da API do chat vira exceção"; `tests/test_config.py`, "teste/eco só com AGENTS_ENV=test", "modelo real exige a chave" e "a chave é SecretStr".

### CA5

**Marca:** teste de unidade

**Cenário:** Dado o schema da mensagem do `chat-events`, quando chega um `autor` com `bot: true`, sem `bot` (evento guardado antes) ou uma menção com `bot`, então os três são aceitos e o `bot` ausente fica ausente. O `compose.yaml` e os `.env.example` da `chat-api` e do `agents` trazem as variáveis novas, conferidos na revisão do diff.

**Teste previsto:** unidade, `packages/chat-events/src/index.spec.ts`, "autor e menção aceitam a marca bot, opcional".

### CA6

**Marca:** revisão humana

**Cenário:** Quem revisa confere que o PR traz os e2e da `chat-api` e os pytest do `agents` (com `respx`) dos CA1 a CA4, a migração `1790000000009-Bots.ts` com a restrição escrita à mão, o `openapi.json` dos dois projetos regravado, e que as conferências `chat-events`, `chat-api` e `agents` da CI estão verdes (o `migration:check` e os testes de snapshot rodam nelas).

## Contrato

### PUT /v1/bot/catalogo · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Guard de bot: `Authorization: Bearer <BOT_TOKEN>`, comparado em tempo constante. Fora do guard de sessão (`@Public()`): o cookie não abre a rota |
| Parâmetros de caminho e de consulta | Nenhum |
| Corpo da requisição | `{ agentes: [{ id, nome, usuario, descricao }] }`, de 0 a `CATALOG_MAX` itens, todos os campos obrigatórios. `id` e `usuario`: string no `formato do @usuário` (o `usuario` é normalizado para minúsculas, sem `@` inicial); `nome`: aparado, de 1 a `PERSON_NAME_MAX`; `descricao`: aparada, de 1 a `AGENT_DESCRIPTION_MAX`. `id` e `usuario` sem repetição na lista |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 204, sem corpo |
| Cabeçalhos de resposta | Nenhum |
| Erros | 400 `dados_invalidos` (corpo fora do schema; id ou @ repetido; @ de um membro ou de um bot de outro agente, com `details.campos`); 401 `credencial_invalida` (sem Bearer, Bearer errado, só cookie) |

### people · chat · alterada

Antes: `email text NOT NULL` (único) e `password_hash text NOT NULL`. Depois:

| Coluna | Tipo | Nulo | Padrão | Observação |
| --- | --- | --- | --- | --- |
| `email` | `text` | sim | — | Vazio só no bot; continua com `UQ_people_email` (o Postgres aceita vários nulos) |
| `password_hash` | `text` | sim | — | Vazio só no bot |
| `type` | `text` | não | `'membro'` | `membro` ou `bot`; quem já existe fica `membro` |
| `agent_id` | `text` | sim | — | Id do agente no catálogo; só no bot; único (`UQ_people_agent_id`) |
| `description` | `text` | sim | — | Descrição do agente; só no bot |
| `connected` | `boolean` | não | `false` | Estado de conexão do bot; sempre falso no membro |
| `out_of_catalog` | `boolean` | não | `false` | Marca "fora do catálogo"; sempre falsa no membro |

- Única nova: `UQ_people_agent_id` em `agent_id`. `UQ_people_username` continua valendo entre membros e bots.
- Índice novo: nenhum (as listas de membros filtram `type`, e o workspace é pequeno).
- `people_type_check`: `"type" IN ('membro', 'bot')`.
- `people_shape_check`: `("type" = 'membro' AND "email" IS NOT NULL AND "password_hash" IS NOT NULL AND "agent_id" IS NULL AND "description" IS NULL) OR ("type" = 'bot' AND "email" IS NULL AND "password_hash" IS NULL AND "agent_id" IS NOT NULL AND "description" IS NOT NULL)`.
- As duas restrições são declaradas com `@Check` na entidade (como em `conversations`) e escritas à mão na migração `1790000000009-Bots.ts`. O `down` apaga os bots antes de voltar o `NOT NULL`.

### Mensagem do `chat-events` · alterada

Não é evento novo: muda o schema que `mensagem_criada`, `mensagem_editada`, a citação e a notificação carregam. Antes: `autor` (e `citacao.autor`, `notificacao.autor`) com `id`, `nome`, `usuario` e `emoji` opcional; `mencoes[]` com `id` e `usuario`. Depois: os dois ganham `bot: boolean`, opcional, para repor sem erro os eventos guardados antes. A API do chat só passa a preenchê-lo quando houver mensagem e menção de bot (fatias 3 e 4).

### GET /health · Serviço de agentes · alterada

Antes: sempre 200 `{status: "ok"}`. Depois: 503 `{status: "registrando"}` até o catálogo ser registrado; 200 `{status: "ok"}` depois. Sem autenticação, como antes.

## Verificação do contrato

- `PUT /v1/bot/catalogo` 204, com upsert, fora do catálogo e volta: CA3.
- `PUT /v1/bot/catalogo` 400 `dados_invalidos` (@ de membro, @ de outro bot, repetição, formato): CA3.
- `PUT /v1/bot/catalogo` 401 `credencial_invalida`: CA2.
- `people`: `UQ_people_username` entre membro e bot: CA1 (`contas`) e CA3 (@ de membro no catálogo).
- `people`: `people_shape_check` e `people_type_check`: CA1.
- `people`: `UQ_people_agent_id`: CA3 (o registro repetido atualiza a mesma linha em vez de criar outra).
- `autor.bot` e `mencoes[].bot` opcionais: CA5.
- `GET /health` 503 e 200: CA4.

## Decisões

- **Nada fica em aberto.** As decisões abaixo que a spec não fixava foram tomadas com a opção recomendada, a pedido do usuário (execução contínua).
- **Nomes das colunas em inglês** (`type`, `agent_id`, `description`, `connected`, `out_of_catalog`), como as outras colunas de `people` e o `type` de `conversations`; os valores (`membro`, `bot`) ficam em português, como os de `conversations.type`.
- **Corpo do catálogo** `{agentes: [...]}` e resposta 204: o processo só precisa saber se registrou, e o objeto deixa espaço para campos novos.
- **Limites novos** `AGENT_DESCRIPTION_MAX` (500) e `CATALOG_MAX` (100): toda entrada da API tem teto; 500 cabe com folga na descrição da spec (cerca de 160 caracteres) e nas que as F1-09 a F1-11 vão crescer. Id do agente segue o `formato do @usuário`, para não criar outra regra. Registrados no LLD.
- **@ em uso por um bot de outro agente** também é `dados_invalidos`, inclusive a troca de @ entre dois agentes no mesmo registro: o caso é raro, e recusar evita violar a unicidade no meio do upsert.
- **Registros simultâneos** (duas instâncias do Serviço de agentes numa implantação) são serializados por `pg_advisory_xact_lock` na transação do upsert; a violação de `UQ_people_username` vinda de um `contas criar` concorrente vira `dados_invalidos`.
- **"Mesmo catálogo, nada muda"**: o `UPDATE` só roda quando nome, @, descrição ou a marca mudam, então `updated_at` também fica igual.
- **Fora do catálogo nesta fatia** grava a marca e `connected = false`, sem evento: a conexão só existe a partir da fatia 2, que acrescenta o `agente_atualizado` a esse caminho; a fatia 6 acrescenta o cancelamento dos pedidos e os avisos.
- **Exclusão do bot num ponto central**: `ConversationAccessService.participantIds` passa a devolver só membros no canal público, o que tira o bot dos contadores, das notificações, das menções, do `mencionaveis`, do "digitando" e dos eventos de conversa. As outras listas de "todos" (`publicChannelVisible`, `PresencePublisher`, `ProfileService.announce`, `GET /v1/membros`, busca de pessoas) filtram `type = 'membro'`. A fatia 3 é quem põe os bots no `mencionaveis` e na extração.
- **Perfil do bot** (`GET /v1/pessoas/:id`) responde `pessoa_inexistente`: o Perfil é de membro (LLD, "Interfaces"), com presença, que o bot não tem. Conversa direta com bot responde `nao_encontrado` e convite de bot, `dados_invalidos`, os códigos que essas rotas já usam para quem não é membro.
- **Sessão de bot impossível também no código**: `SessionAuth.validate` devolve `null` para quem não é `membro`, e `toMember` só aceita membro, porque `email` e `password_hash` passam a aceitar nulo no tipo da entidade.
- **Código de erro novo só o desta fatia** (`credencial_invalida`); os outros da spec entram com as rotas que os usam.
- **Módulo `agents/` na `chat-api`** (`src/agents/`), com o guard, o controller e o serviço do catálogo; a fatia 2 acrescenta ali o `GET /v1/agentes` e a conexão.
- **OpenAPI da `chat-api`** ganha o esquema `bearer` com o nome `bot` (`addBearerAuth` e `@ApiBearerAuth('bot')`).
- **`BOT_TOKEN` com no mínimo 32 caracteres** no schema da `chat-api` e no `Settings`: barra segredo curto; o valor falso do Compose cumpre.
- **`Settings` com as seis variáveis já nesta fatia**, como pede o CA4: `REDIS_URL` (`RedisDsn`), `MODEL`, `MODEL_API_KEY` (`SecretStr | None`, obrigatória quando `MODEL` não é `teste/eco`), `SERVICE_TOKEN` e `BOT_TOKEN` (`SecretStr`) e `AGENTS_ENV` (`development`, `test` ou `production`), com a recusa do `teste/eco` fora de `test`. O cliente do Redis, o `litellm` e o uso do `SERVICE_TOKEN` entram na fatia 4.
- **`Settings` deixa de ler o `.env` por conta própria** (`env_file` sai do `SettingsConfigDict`): o Compose já o carrega (`env_file` opcional, como diz a spec), e os testes ficam livres do `.env` local de quem roda.
- **Subpacote `agents/assistente/` só com o catálogo** (`catalog.py`, com a entrada do catálogo) nesta fatia; `agent.py`, com `root_agent`, `App`, as instruções e o `LiteLlm`, e o `from . import agent` no `__init__.py` entram na fatia 4, com a dependência `litellm`. O catálogo do serviço é a lista em `agents_service/catalog.py`, que importa a entrada de cada subpacote: acrescentar um agente é criar o subpacote e pôr a entrada na lista.
- **Registro em segundo plano no `lifespan`**: uma tarefa `asyncio` registra enquanto a app já responde, para o `/health` dizer 503; tentativas sem limite, com espera de 1 s dobrando até 30 s; falha de rede e 5xx em `warning`, 4xx em `error` (credencial ou catálogo errados pedem correção, mas tentar de novo deixa a correção valer sem reiniciar o serviço). A tarefa é cancelada no fim do `lifespan`, e o cliente `httpx` fechado.
- **Sem conferência de saúde do `agents` no Compose**: o contêiner não sobe a app sozinho, e um `healthcheck` prenderia o `up --wait`.
- **Compose**: `AGENTS_ENV: ${AGENTS_ENV:-development}`, para a CI e o `e2e.sh` trocarem por `test` quando passarem a subir o serviço (fatias 4 e 7); `MODEL` e `MODEL_API_KEY` só no `apps/agents/.env`; o `BOT_TOKEN` igual nos dois serviços. As variáveis do `web` (`AGENTS_URL`, `SERVICE_TOKEN`) entram na fatia 4, com o BFF que as usa.
- **`httpx` passa a dependência de produção** e `respx` entra nas de desenvolvimento; `redis` e `fakeredis` ficam para a fatia 4.

## Arquivos e interfaces

**`chat-api`**

- `migrations/1790000000009-Bots.ts`: classe `Bots1790000000009`, com o contrato de `people` e as restrições à mão; registrada em `src/database/data-source.ts`.
- `src/database/entities/person.entity.ts`: `type: 'membro' | 'bot'`, `agentId`, `description`, `connected`, `outOfCatalog`; `email` e `passwordHash` como `string | null`; `@Check('people_type_check')` e `@Check('people_shape_check')`.
- `src/config/env.ts`: `BOT_TOKEN: z.string().min(32)`. `src/config/env.spec.ts`: o caso da variável nova.
- `src/config/values.ts`: `AGENT_DESCRIPTION_MAX = 500`, `CATALOG_MAX = 100`.
- `src/errors/app-error.ts`: `credencial_invalida` em `ERROR_CODES`.
- `src/agents/bot.guard.ts`: `BotGuard implements CanActivate`; lê o Bearer, compara com `timingSafeEqual` sobre os SHA-256 do recebido e do `BOT_TOKEN`; recusa com `AppError('credencial_invalida', 401, ...)`.
- `src/agents/catalog.schemas.ts`: `catalogSchema` (Zod) e `CatalogDto`, com a recusa de id e @ repetidos.
- `src/agents/catalog.service.ts`: `CatalogService.register(entries: CatalogDto['agentes']): Promise<void>`, numa transação com `pg_advisory_xact_lock`: confere os @ em uso, insere os novos, atualiza os que mudaram, marca os ausentes e desmarca os que voltaram.
- `src/agents/catalog.controller.ts`: `@Controller('bot/catalogo')`, `@Public()`, `@UseGuards(BotGuard)`, `@ApiBearerAuth('bot')`; `@Put() @HttpCode(204) register(@Body({ schema: catalogSchema }))`.
- `src/agents/agents.module.ts`: `AgentsModule`, com `TypeOrmModule.forFeature([PersonEntity])`; importado no `src/app.module.ts`.
- `src/openapi/document.ts`: `addBearerAuth` com o nome `bot`; `set('/v1/bot/catalogo', 'put', { 204, 400, 401 }, corpo)`.
- `openapi.json`: regravado com `pnpm openapi`.
- `src/conversations/conversation-access.service.ts`: `participantIds` do canal público só com `type = 'membro'`.
- `src/conversations/conversation-events.service.ts` (`publicChannelVisible`), `src/realtime/presence-publisher.service.ts` (`announce`), `src/people/profile.service.ts` (`announce`), `src/conversations/members.controller.ts` (`list`): só membros.
- `src/people/directory.service.ts`: `search` só membros; `profile` responde `pessoa_inexistente` para bot.
- `src/conversations/conversations.service.ts`: `openDirect` com bot é `nao_encontrado`; `invite` com bot é `dados_invalidos`.
- `src/accounts/people.service.ts`: `findByEmail` só membros; `create` grava `type: 'membro'`.
- `src/auth/member.ts` e `src/auth/session-auth.provider.ts`: `toMember` só de membro; `validate` devolve `null` para bot.
- `src/auth/login.service.ts` e `src/auth/password.service.ts`: `passwordHash ?? undefined` no `verify`.
- `.env.example`: `BOT_TOKEN`.
- `test/support/env.ts`: `BOT_TOKEN`. `test/support/test-app.ts`: `registerCatalog(agentes, token?)`, que chama a rota com o Bearer.
- `test/bots.e2e-spec.ts`: os casos dos CA1 a CA3.

**`agents`**

- `pyproject.toml` e `uv.lock`: `httpx` nas dependências; `respx` nas de desenvolvimento.
- `src/agents_service/config.py`: `Settings` com `chat_api_url`, `redis_url`, `model`, `model_api_key`, `service_token`, `bot_token`, `agents_env`, e o `model_validator` do `teste/eco` e da chave; sem `env_file`.
- `src/agents_service/agents/assistente/__init__.py` e `catalog.py`: `CATALOG_ENTRY: CatalogEntry` com id, nome, @ e a descrição da spec.
- `src/agents_service/catalog.py`: `CatalogEntry` (Pydantic: `id`, `nome`, `usuario`, `descricao`) e `CATALOG: list[CatalogEntry]`.
- `src/agents_service/chat_api.py`: `ChatApiClient(base_url, bot_token)`, com `httpx.AsyncClient` e tempo limite de `BOT_ROUTE_TIMEOUT_S = 5`; `async register_catalog(entries) -> None`; `ChatApiError(status, code)` para resposta fora de 2xx; `aclose()`.
- `src/agents_service/registration.py`: `Readiness` (marca de pronto) e `async register_until_done(client, catalog, readiness, sleep=asyncio.sleep)`, com `RETRY_FIRST_S = 1` e `RETRY_MAX_S = 30`.
- `src/agents_service/main.py`: `lifespan` cria o cliente e a tarefa de registro e os guarda em `app.state`; `GET /health` responde 503 `{status: "registrando"}` ou 200 `{status: "ok"}`, com o 503 declarado em `responses`.
- `openapi.json`: regravado com `uv run openapi`.
- `.env.example`: as seis variáveis novas, com valores falsos, e o comentário sem o "rodar fora do Compose".
- `tests/conftest.py`: as variáveis de teste (`AGENTS_ENV=test`, `MODEL=teste/eco`, tokens falsos) e um `respx` autouse que responde 204 ao catálogo.
- `tests/test_config.py`, `tests/test_health.py`, `tests/test_chat_api.py`, `tests/test_registration.py`: os casos do CA4.

**`chat-events` e Compose**

- `packages/chat-events/src/index.ts`: `bot: z.boolean().optional()` no `memberRefSchema` e no item de `mencoes`.
- `packages/chat-events/src/index.spec.ts`: o caso do CA5.
- `compose.yaml`: `chat-api` com `BOT_TOKEN`; `agents` com `REDIS_URL`, `SERVICE_TOKEN`, `BOT_TOKEN`, `AGENTS_ENV: ${AGENTS_ENV:-development}` e `env_file` opcional de `./apps/agents/.env`.

## Testes existentes que mudam

- `apps/chat-api/test/openapi.e2e-spec.ts`: a lista de caminhos ganha `/v1/bot/catalogo`, porque a rota é nova.
- `apps/chat-api/test/support/env.ts`: ganha `BOT_TOKEN`, sem o qual a app não sobe.
- `apps/agents/tests/test_health.py`: o 200 passa a valer só depois do registro (com o `respx` do `conftest.py`), porque a saúde agora espera o catálogo.
- `apps/agents/tests/test_config.py` e `tests/conftest.py`: as variáveis novas são obrigatórias.
- `apps/agents/tests/test_openapi.py`: sem mudança no teste; o snapshot muda com o 503.

## Mudança de dados

Os membros que já existem ficam com `type = 'membro'` pelo padrão da coluna, na migração. Nenhum bot nasce na migração: o primeiro registro do catálogo os cria. No ambiente local, quem tem `apps/agents/.env` renomeia `GEMINI_API_KEY` para `MODEL_API_KEY` e acrescenta `MODEL` (spec, "Configuração e ambiente"); o arquivo fica fora do git.

## Documentos atualizados

- `docs/lld.md`, seção "Interfaces", linha `PUT /v1/bot/catalogo`: os limites do corpo, a resposta 204 e os casos de `dados_invalidos` (repetição e @ de um bot de outro agente).
- `docs/lld.md`, seção "Valores e configuração": linhas `Tamanho da descrição do agente` e `Agentes por catálogo`, planejadas.
