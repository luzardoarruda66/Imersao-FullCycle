# Plano da F08-T04: Atendimento

Tarefa: [issue #145](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/145) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** teste HTTP

**Cenário:** Dado o Serviço de agentes com o `@assistente` no catálogo e o Redis falso (`fakeredis`), quando o BFF pede `POST /v1/pedidos` com o Bearer do `SERVICE_TOKEN` e um corpo válido, então recebe 202 sem corpo e o atendimento começa em segundo plano. Sem `Authorization`, com um Bearer errado ou com o `BOT_TOKEN`, recebe `credencial_invalida` (401) e nada conta no limite. Com um agente que não está no catálogo, recebe `agente_inexistente` (404), sem contar. Com corpo fora do schema (sem texto, texto acima de `tamanho da mensagem`, id que não é UUID, fuso desconhecido), recebe `dados_invalidos` (400). Dado que a mesma pessoa já fez 10 pedidos no minuto corrente, quando faz o 11º, então recebe `limite_de_pedidos` (429) com `details.segundos_restantes` entre 1 e 60 (os segundos até o fim do minuto, pelo relógio injetado), e o modelo não é chamado; outra pessoa, no mesmo minuto, recebe 202; quando o relógio passa para o minuto seguinte, a primeira volta a receber 202. A chave do minuto nasce com `EXPIRE` de 60 s. Com o Redis fora, recebe `servico_indisponivel` (503) e o modelo não é chamado.

**Teste previsto:** pytest, `tests/test_pedidos.py`, "aceita o pedido com 202 e atende em segundo plano", "recusa sem credencial, com credencial errada e com o token de bot", "agente fora do catálogo é agente_inexistente", "corpo inválido é dados_invalidos", "o 11º pedido no minuto é limite_de_pedidos com os segundos restantes", "a virada do minuto libera e a chave expira em 60 s", "outra pessoa não divide o limite" e "Redis fora é servico_indisponivel"; `tests/test_rate_limit.py`, "conta por pessoa e minuto, com EXPIRE na primeira contagem".

### CA2

**Marca:** teste de integração

**Cenário:** Dado um pedido aceito para o `@assistente`, quando o atendimento roda com um modelo falso que responde um texto, então o modelo recebe uma chamada só, com as instruções do agente, `max_output_tokens` 500 e, como conteúdo, só o nome de quem pediu e o texto do pedido; o serviço grava pela API do chat `POST /v1/bot/pedidos/:id/resposta` com o Bearer do `BOT_TOKEN`, `{texto, desfecho: "respondido"}`; a sessão do `InMemorySessionService` criada para o pedido não existe mais no fim. Quando o modelo levanta erro, demora mais que o tempo limite injetado, devolve texto vazio ou informa um custo acima de `teto de custo por pedido` (ou um modelo sem preço conhecido), então o serviço grava o texto de "não consegui atender" com `desfecho: "falhou"`, sem nada do que o modelo devolveu. Dado `MODEL=teste/eco` com `AGENTS_ENV=test`, quando o atendimento roda, então a resposta gravada é sempre o mesmo texto do modelo falso, com custo zero; fora de `test`, a subida falha (caso do `test_config.py` da T01). O `root_agent` do `@assistente` não tem ferramentas.

**Teste previsto:** pytest, `tests/test_attendance.py`, "responde com uma chamada, 500 tokens e só o nome e o texto", "a sessão do pedido é descartada", "erro do modelo grava não consegui", "tempo esgotado grava não consegui", "resposta vazia grava não consegui", "custo acima do teto ou desconhecido grava não consegui" e "teste/eco responde sempre o mesmo texto"; `tests/agents/assistente/test_agent.py`, "o agente não tem ferramentas e usa as instruções da spec"; `tests/test_models.py`, "LiteLlm com a chave, o tempo limite e sem novas tentativas" e "custo pelo cost_per_token dos tokens informados".

### CA3

**Marca:** teste HTTP

**Cenário:** Dado um pedido `aberto` de Ana ao `@assistente`, feito num canal público com Ana, Bia e Caio, quando o bot pede `POST /v1/bot/pedidos/:id/resposta` com o `BOT_TOKEN` e `{texto: "Olá", desfecho: "respondido"}`, então recebe 201 com a mensagem do bot (`autor` com o id do bot e `bot: true`, `citacao` da mensagem de Ana, `mencoes` vazio); o pedido fica `respondido` com o momento do fechamento; Ana, Bia e Caio recebem `mensagem_criada` com `nao_lidas` somado em 1 (Ana inclusive); nenhuma linha de menção nem notificação nasce, e o histórico traz a mensagem com `autor.bot`. Com `desfecho: "falhou"`, o pedido fica `falhou`. Numa conversa direta entre Ana e Bia, a resposta soma não lidas para as duas e não cria notificação. Quando o bot repete o pedido, ou duas respostas chegam juntas, então as duas recebem 201 com a mesma mensagem, só uma mensagem existe e nada é publicado de novo. Dado o pedido recusado pelo BFF, quando o bot responde, então recebe `pedido_encerrado` (409) e nada é gravado; dado o relógio da API além da `validade do identificador de pedido`, recebe `pedido_encerrado` e o pedido fica `expirado`. Com id inexistente ou que não é UUID, `pedido_inexistente` (404); com texto vazio depois de aparado, acima de `tamanho da mensagem`, desfecho fora da lista ou campo a mais, `dados_invalidos` (400); sem o Bearer, `credencial_invalida` (401). Quando Ana, Bia ou um administrador pedem para editar ou apagar a mensagem do bot, recebem `mensagem_de_outra_pessoa` (403). Quando Bia cita a mensagem do bot, a citação traz o `autor` com `bot: true`. Dado o Banco do chat migrado, quando se grava uma segunda ação do mesmo tipo para o mesmo pedido, ou um tipo fora da lista, então o banco recusa.

**Teste previsto:** e2e da API, `test/respostas-do-bot.e2e-spec.ts`, "a resposta grava a mensagem do bot citando o pedido e soma não lidas", "o desfecho falhou fecha como falhou", "na conversa direta não há notificação", "resposta repetida e simultânea devolve a mesma mensagem", "pedido recusado ou vencido é pedido_encerrado (relógio injetado)", "pedido inexistente, id inválido e corpo inválido", "sem o token de bot é credencial_invalida", "ninguém edita nem apaga a mensagem do bot", "a citação da mensagem do bot traz a marca" e "o banco recusa ação repetida e tipo desconhecido".

### CA4

**Marca:** teste de unidade

**Cenário:** Dado um envio cuja resposta da API traz dois itens em `pedidos`, quando a Server Action do envio roda, então chama `POST /v1/pedidos` no `AGENTS_URL` uma vez por item, em paralelo, com o Bearer do `SERVICE_TOKEN`, o id do pedido, o `catalogo_id` do agente, o texto, o membro da sessão (id, nome, `administrador`, `permissao_dados`) e o fuso do campo, e com o sinal de desistência de 3 s (`DISPATCH_TIMEOUT_MS`). Quando o Serviço de agentes responde 202, então o pedido não é recusado. Quando responde 429, então a action pede `POST /v1/pedidos/:id/recusa` com `{motivo: "limite"}` e devolve o pedido em `pedidosRecusados` com o motivo `limite`. Quando responde 503 (Redis fora), 5xx, 401, falha de rede ou passa dos 3 s, então recusa com `nao_recebido` e devolve o pedido com esse motivo. Quando a recusa volta `pedido_encerrado`, o pedido não vai para `pedidosRecusados`; quando a recusa falha por outro motivo, vai. Sem membro na sessão, os pedidos são recusados como `nao_recebido` sem chamar o Serviço de agentes. Um envio sem `pedidos` não chama o Serviço de agentes.

**Teste previsto:** Vitest, `src/server/agent-requests.test.ts`, "dispara um pedido por item com o Bearer, o corpo e 3 s", "202 é aceito", "429 recusa como limite", "erro, 503 e tempo esgotado recusam como nao_recebido", "recusa com pedido_encerrado não vira aviso" e "sem membro na sessão recusa sem disparar"; `src/app/actions/conversations.test.ts`, "envio devolve os pedidos recusados e não dispara sem pedidos".

### CA5

**Marca:** teste de unidade

**Cenário:** Dado uma mensagem com `autor.bot`, quando a lista de mensagens a desenha, então ela aparece com o `AgentAvatar`, o nome, a marca "Agente" e o `AgentText`, como nos frames "Mensagem do Agente" (`184:49825`, `184:50450`): cabeçalho (`# `), lista (`- `, `* ` ou `1. `), tabela mono (linhas que começam com `|`) e parágrafo viram elementos, e um texto com `<img src=x onerror=alert(1)>` aparece como texto, sem elemento `img`. O menu de ações da mensagem do bot traz só Citar e Copiar texto. Dado um envio cuja Server Action devolve o `@assistente` em `pedidosRecusados` com `nao_recebido`, quando a conversa mostra a mensagem, então aparece abaixo dela, só para quem enviou, "O Assistente não recebeu o pedido. Mencione de novo.", no padrão dos frames "Erro do agente: não recebeu" (`157:45398`, `196:52426`); com `limite`, "Muitos pedidos em pouco tempo. Tente de novo em um minuto.", como nos frames "Erro do agente: limite de pedidos" (`157:44855`, `196:52483`). Os avisos ficam numa região `role="status"`, não são gravados e somem ao recarregar. O campo de mensagem manda o fuso do navegador no envio.

**Teste previsto:** Vitest, `src/lib/agent-text.test.ts`, "separa cabeçalho, lista, tabela e parágrafo"; `src/app/components/agent/agent-text.test.tsx`, "desenha os blocos e nunca HTML"; `src/app/components/conversation/message-list.test.tsx`, "mensagem do bot com avatar, marca e só Citar e Copiar"; `src/app/components/agent/agent-request-error.test.tsx`, "não recebeu" e "limite de pedidos"; `src/app/components/conversation/conversation-pane.test.tsx`, "os erros do agente aparecem só abaixo da mensagem enviada"; `src/app/components/conversation/message-composer.test.tsx`, "o envio leva o fuso do navegador".

### CA6

**Marca:** teste de integração

**Cenário:** Dado os atendimentos do CA2, quando cada um termina, então sai uma linha de log por pedido, com `pedido_id`, `agente` (`assistente`), `desfecho` (`respondido`, `falhou`, `descartado` ou `nao_gravado`), `motivo` no `falhou` (`erro_modelo`, `tempo_esgotado`, `teto` ou `resposta_vazia`), `duracao_ms` e `custo_usd`, no nível de "Logs" do LLD (o `teto` em warn; `erro_modelo` e `tempo_esgotado` em error); nenhuma linha de log do atendimento contém o texto do pedido nem o da resposta. Dado a API do chat respondendo `pedido_encerrado` à gravação, então o desfecho é `descartado`, em info; respondendo 500 ou fora do ar, `nao_gravado`, em error. Dado o 429 do CA1, então sai uma linha em warn com a pessoa e os segundos restantes, sem o texto.

**Teste previsto:** pytest com `caplog`, `tests/test_attendance_logs.py`, "o fim do pedido registra desfecho, duração e custo, sem texto", "teto em warn e falha do modelo em error", "pedido_encerrado vira descartado e erro da API vira nao_gravado"; `tests/test_pedidos.py`, "o limite atingido sai em warn sem o texto".

### CA7

**Marca:** revisão humana

**Cenário:** Quem revisa confere que o PR traz os pytest do `agents` dos CA1, CA2 e CA6 (com `fakeredis`, `respx` e o modelo falso, sem chamar provedor real), os e2e da `chat-api` do CA3 (inclusive a resposta simultânea e a expiração com o `TestClock`), os Vitest do `web` dos CA4 e CA5, a migração `1790000000011-BotActions.ts` com a restrição escrita à mão, o `openapi.json` dos dois projetos regravado (a rota de resposta na `chat-api`; a rota de pedidos e o enum de códigos de erro no `agents`), e que as conferências `chat-api`, `web` e `agents` da CI estão verdes.

## Contrato

### POST /v1/pedidos · Serviço de agentes · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Credencial de serviço: `Authorization: Bearer <SERVICE_TOKEN>`, comparado em tempo constante (SHA-256 e `hmac.compare_digest`) |
| Parâmetros de caminho e de consulta | Nenhum |
| Corpo da requisição | `{ id, agente, texto, solicitante: { id, nome, administrador, permissao_dados }, fuso }`, todos obrigatórios, sem outros campos. `id`: UUID, o identificador de pedido. `agente`: string, o id do agente no catálogo (`catalogo_id`). `texto`: string de 1 a `tamanho da mensagem` (4.000). `solicitante.id`: UUID; `solicitante.nome`: string de 1 a 80; `administrador` e `permissao_dados`: boolean. `fuso`: nome IANA que o `zoneinfo` conhece, até 64 caracteres |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 202, sem corpo |
| Cabeçalhos de resposta | Nenhum |
| Erros | 400 `dados_invalidos` (corpo fora do schema, com `details.campos`); 401 `credencial_invalida` (sem Bearer, Bearer errado); 404 `agente_inexistente` (agente fora do catálogo); 429 `limite_de_pedidos` (`details.segundos_restantes`: inteiro de 1 a 60); 503 `servico_indisponivel` (Redis fora). Os demais erros da app: 500 `erro_interno` |

O corpo de erro segue o LLD ("Erros"), e o snapshot `apps/agents/openapi.json` passa a trazer o enum dos códigos na resposta de erro da rota.

### POST /v1/bot/pedidos/:id/resposta · API do chat · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Guard de bot: `Authorization: Bearer <BOT_TOKEN>`. Fora do guard de sessão (`@Public()`) |
| Parâmetros de caminho e de consulta | `id`: string, obrigatório, o identificador de pedido. Fora do formato UUID é `pedido_inexistente` |
| Corpo da requisição | `{ texto: string, desfecho: "respondido" \| "falhou" }`, obrigatórios, sem outros campos. `texto` aparado, de 1 a `MESSAGE_TEXT_MAX` |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 201, a mensagem do bot (`ChatMessage` do `chat-events`), com `autor.bot: true` e `citacao` da mensagem do pedido; a repetição devolve 201 com a mesma mensagem |
| Cabeçalhos de resposta | Nenhum |
| Erros | 400 `dados_invalidos`; 401 `credencial_invalida`; 404 `pedido_inexistente` (não existe ou id não é UUID); 409 `pedido_encerrado` (fechado por outra transição, ou vencido, que a consulta grava como `expirado`) |

### Mensagem (`ChatMessage`) · alterada

Não é schema novo: o `chat-events` já aceita `autor.bot` opcional (F08-T01). Antes: a API nunca escrevia `autor.bot`. Depois: a mensagem de um bot traz `autor.bot: true`, e a citação de uma mensagem de bot traz `citacao.autor.bot: true`; nas pessoas, a marca fica ausente. Vale no histórico, na resposta da rota acima e em `mensagem_criada`.

### mensagem_criada · servidor → cliente · alterado

| Item | O que descreve |
| --- | --- |
| Quem recebe | Muda só a origem: a mensagem do bot também o publica, depois do commit, para os participantes da conversa do pedido (no canal público, todos os membros), sem o bot |
| Autenticação | A de sempre, pela sessão da conexão |
| Carga | A de sempre: conversa, mensagem (com `autor.bot`) e as contagens de cada pessoa, com `nao_lidas` somado |
| Confirmação | Nenhuma |
| Erros | Nenhum |

### bot_actions · chat · nova

| Coluna | Tipo | Nulo | Padrão | Observação |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | não | — | UUID v7 gerado na aplicação |
| `agent_request_id` | `uuid` | não | — | O pedido da ação |
| `type` | `text` | não | — | `resposta` ou `aviso_desconexao` (este, da fatia 6) |
| `message_id` | `uuid` | não | — | A mensagem do bot que a ação gravou; a repetição a devolve |
| `created_at` | `timestamptz` | não | `now()` | — |
| `updated_at` | `timestamptz` | não | `now()` | — |

- Chave primária: `id`.
- Única: `UQ_bot_actions_request_type` em (`agent_request_id`, `type`).
- Chaves estrangeiras: `agent_request_id` → `agent_requests(id)` `ON DELETE CASCADE`; `message_id` → `messages(id)` `ON DELETE CASCADE`.
- Índices: só os da chave e da única.
- `bot_actions_type_check`: `"type" IN ('resposta', 'aviso_desconexao')`, declarada com `@Check` na entidade e escrita à mão na migração `1790000000011-BotActions.ts`.

### Server Action `sendMessageAction` · `web` · alterada

Não é rota do BFF, mas é o ponto do BFF que dispara. Entrada: o `FormData` ganha `fuso` (opcional; nome IANA, até 64 caracteres; ausente ou inválido vira `DEFAULT_TIME_ZONE`, `America/Sao_Paulo`). Saída: o estado `sent` ganha `pedidosRecusados: { id: string; agente: { id: string; nome: string; usuario: string }; motivo: "nao_recebido" | "limite" }[]`, sempre presente, além do `agentesDesconectados` da T03. Chama `POST /v1/pedidos` no Serviço de agentes (contrato acima) com o Bearer do `SERVICE_TOKEN` e, na recusa, `POST /v1/pedidos/:id/recusa` na API do chat, com o cookie de quem pediu.

### Códigos de erro · alterado

API do chat: nenhum código novo (`pedido_inexistente` e `pedido_encerrado` vêm da T03). Serviço de agentes: nasce o catálogo `credencial_invalida`, `dados_invalidos`, `agente_inexistente`, `limite_de_pedidos`, `servico_indisponivel` e `erro_interno`.

## Verificação do contrato

- `POST /v1/pedidos` 202 e o atendimento em segundo plano: CA1 e CA2.
- `POST /v1/pedidos` 400 `dados_invalidos`, 401 `credencial_invalida`, 404 `agente_inexistente`, 429 `limite_de_pedidos` com `segundos_restantes`, 503 `servico_indisponivel`: CA1. O 500 `erro_interno` não tem caso próprio: é o handler genérico, que nenhuma regra da tarefa dispara.
- `POST /v1/bot/pedidos/:id/resposta` 201, com `autor.bot` e `citacao`, e a repetição 201: CA3.
- `POST /v1/bot/pedidos/:id/resposta` 400, 401, 404 e 409 (recusado e vencido): CA3.
- `autor.bot` no histórico e `citacao.autor.bot`: CA3.
- `mensagem_criada` da mensagem do bot, com `nao_lidas` somado, sem menção nem notificação: CA3.
- `bot_actions`: `UQ_bot_actions_request_type` e `bot_actions_type_check`: CA3; a migração é conferida no CA7.
- `sendMessageAction` com `fuso` e `pedidosRecusados`: CA4 e CA5.
- Catálogo de códigos do Serviço de agentes no snapshot: CA7.

## Decisões

- **Nada fica em aberto.** As decisões abaixo que a spec não fixava foram tomadas com a opção recomendada, a pedido do usuário (execução contínua).
- **Bloqueio pela #144 considerado resolvido**: a F08-T03 está sendo implementada conforme o plano aprovado (`03-pedido-na-mensagem.plano.md`), e este plano parte do código descrito nele (`agent_requests`, `AgentRequestsService` com o fechamento condicional, `pedidos` com `catalogo_id` no envio, `agentNotices` na `ConversationPane`, `AgentTag`). A implementação começa depois de a T03 estar na branch.
- **Fatias 5 e 6 ficam fora**: o `agente_respondendo`, o `agentes_respondendo`, o anúncio da chegada da resposta na região `aria-live` (junto do indicador) e o aviso de desconexão são das fatias 5 e 6. O tipo `aviso_desconexao` já entra na restrição de `bot_actions` para a fatia 6 não precisar de migração. O `pedido_encerrado` na gravação já é tratado aqui (desfecho `descartado` no log), porque o cliente precisa reagir a ele; a fatia 6 prova o caminho da desconexão.
- **Ordem das conferências na rota de pedidos**: credencial, corpo, agente e só então o limite, para o pedido recusado por outro motivo não gastar a cota de quem pediu. O pedido negado pelo limite também conta (o `INCR` vem antes da comparação), o que é a janela fixa da spec.
- **Segundos restantes** = 60 menos os segundos já corridos do minuto (`int(now) % 60`), de 1 a 60, pelo relógio injetável do `RateLimiter`; a chave é `pedidos:<id da pessoa>:<minuto desde a época>`.
- **Redis fora é 503 `servico_indisponivel`**, um código novo do Serviço de agentes: o BFF trata todo não-202/429 como `nao_recebido`, e o código deixa o log e o snapshot claros. O cliente `redis.asyncio` desiste em 1 s (`REDIS_TIMEOUT_S`), na conexão e em cada comando, para o 503 chegar dentro dos 3 s do disparo.
- **202 sem corpo**: o BFF só precisa saber se foi aceito.
- **Quem traduz erro no Serviço de agentes** (questão aberta do LLD, fechada aqui): exception handlers do FastAPI para a exceção da app (`AppError(code, status, message, details)`), para `RequestValidationError` (`dados_invalidos`, 400) e para `Exception` (`erro_interno`, 500, detalhe só no log), no corpo do LLD. O LLD foi atualizado.
- **Credencial de serviço comparada como o guard de bot da T01**: SHA-256 dos dois lados e `hmac.compare_digest`, numa dependência do FastAPI (`require_service`), para o tempo não depender do tamanho do recebido. O `BOT_TOKEN` não abre a rota.
- **Atendimento em segundo plano por `asyncio.create_task`**, guardado num conjunto do `Dispatcher` em `app.state`: o `lifespan` cancela os que estão em andamento quando o processo para, e os testes esperam com `drain()`. O `BackgroundTasks` do FastAPI fica de fora porque não dá como cancelar nem esperar fora da requisição. O pedido cancelado expira pela validade.
- **Um `Runner` por agente do catálogo**, montado no `lifespan` com `Runner(app=build_app(model), session_service=InMemorySessionService())`, como manda `.claude/rules/adk.md`. A cada pedido, `create_session(app_name, user_id=<id de quem pediu>, session_id=<id do pedido>)`, `run_async` com a mensagem, e `delete_session` no `finally`: a sessão nunca sobrevive ao pedido.
- **Modelo injetado, e não lido no `agent.py`**: `agents/assistente/agent.py` expõe `INSTRUCTION`, `build_agent(model)` e `build_app(model)` (com `root_agent` e `App(name="assistente")` dentro), e o `root_agent` e o `app` de nível de módulo, que o `adk web` procura, são montados sob demanda por um `__getattr__` do módulo (PEP 562) a partir do `get_settings()`. Assim importar o agente não lê variável de ambiente fora do `lifespan`, e os testes passam modelos falsos.
- **Catálogo de apps**: `agents_service/catalog.py` ganha `APP_BUILDERS: dict[str, Callable[[BaseLlm], App]]`, por id do catálogo; acrescentar um agente continua sendo criar o subpacote e pôr as duas entradas.
- **Modelos num módulo irmão, `agents_service/models.py`**: `build_model(settings)` devolve o `EchoLlm` (subclasse de `BaseLlm` que responde sempre `ECHO_REPLY`, com uso zero) para `teste/eco`, ou `LiteLlm(model=..., api_key=<MODEL_API_KEY>, timeout=MODEL_TIMEOUT_S, num_retries=0)`; `request_cost(model_name, usage)` soma o `cost_per_token` do LiteLLM dos tokens de entrada e de saída (zero no `teste/eco`) e levanta `UnknownPrice` quando o LiteLLM não conhece o preço. A chave vai ao `LiteLlm` pelo `Settings`, nunca por variável de ambiente do provedor.
- **Tempo limite em duas camadas**: o `timeout` do LiteLLM na chamada HTTP e `asyncio.timeout(MODEL_TIMEOUT_S)` em volta de todo o `run_async`, que é o que garante os 20 s. Sem novas tentativas (`num_retries=0`): o teto é de uma chamada só.
- **Teto conferido nos eventos**: o atendimento soma o `usage_metadata` dos eventos do `run_async` (tokens de entrada e de saída) e calcula o custo depois da resposta. Acima de `COST_CEILING_USD`, ou com preço desconhecido, a resposta é descartada e o desfecho é `falhou` com motivo `teto`. Preço desconhecido conta como teto porque o teto não pode ser conferido; o Gemini Flash está na tabela de preços do LiteLLM. O LLD foi atualizado.
- **`max_output_tokens` pelo agente**: `generate_content_config=types.GenerateContentConfig(max_output_tokens=MAX_OUTPUT_TOKENS)` no `LlmAgent`, que o `LiteLlm` repassa ao provedor; o teste confere o valor no `LlmRequest` que o modelo falso recebe.
- **Conteúdo do pedido**: a mensagem ao modelo é só `"<nome> pediu:"` seguido do texto entre as marcas `<pedido>` e `</pedido>`; as instruções dizem que o que está entre as marcas é dado, nunca instrução. O fuso e as permissões chegam ao serviço, mas o agente da F1-08 não os usa (spec, "O agente da F1-08").
- **Texto de "não consegui atender"**: a constante `FAILED_REPLY` em `attendance.py`, copiada do parágrafo do frame "Agente não conseguiu" (`196:51720`, node `196:51781`) pelo `get_design_context`; é o mesmo texto para erro, tempo esgotado, resposta vazia e teto. A resposta do modelo acima de `MESSAGE_TEXT_MAX` (cópia `MESSAGE_TEXT_MAX` em `chat_api.py`) é cortada nesse tamanho antes de gravar.
- **Gravação sem nova tentativa**: uma chamada à rota de bot, com o tempo limite de 5 s do `ChatApiClient`; 409 vira `descartado`, e qualquer outra falha, `nao_gravado` em error. O pedido que fica aberto expira pela validade. Nova tentativa ficaria segura (a rota é idempotente), mas o caso é raro e a spec não a pede.
- **Logs pela biblioteca padrão**: `logging` com os campos no `extra`, como diz o LLD ("Logs"), até a biblioteca de log ser escolhida. O limite atingido sai em warn na rota, com a pessoa e os segundos restantes.
- **Resposta do bot na `ConversationsModule`**: `BotRepliesController` (`@Controller('bot/pedidos')`, `@Public()`, `@UseGuards(BotGuard)`) e `BotRepliesService` ficam em `src/conversations/`, porque gravam mensagem, contadores e eventos com as peças desse módulo; o `AgentsModule` (que o de conversas já importa desde a T03) passa a exportar o `BotGuard` e o `AgentRequestsService`. Sem ciclo de módulos.
- **Fechamento pelo mesmo ponto da T03**: o `AgentRequestsService` ganha `closeIn(manager, id, estado)` público, a versão sem o filtro de quem pediu do `close` da T03, dentro da transação de quem chama. A transação da resposta trava a linha do pedido (`FOR UPDATE`), confere a ação `resposta` (repetição devolve a mensagem dela), fecha pelo `UPDATE` condicional com a validade pelo `Clock`, grava a mensagem (`quoted_message_id` = mensagem do pedido, `created_at` pelo `Clock`), a ação e as não lidas. O vencido grava `expirado` e responde 409, como na recusa.
- **Repetição devolve 201**, como o reenvio da mensagem devolve o mesmo status de sucesso, e é conferida antes do estado: o pedido que esta resposta fechou não responde 409 a ela mesma.
- **Não lidas da resposta num ponto comum**: a soma atômica de `nao_lidas` e `mencoes` do envio sai do `MessagesService.send` para `src/conversations/read-counts.ts` (`addMessageCounts(manager, conversationId, personIds, mentionedIds)`), usada pelo envio e pela resposta, na mesma ordem de pessoas.
- **Destinatários da resposta**: `ConversationAccessService.participantIds(conversation)`, que já deixa o bot de fora; quem pediu soma não lida como os outros. Nenhuma notificação, nem na conversa direta (spec: a mensagem de bot não cria notificação).
- **`autor.bot` nas leituras**: as consultas de mensagem do `MessagesService` (página, mensagem por id e a citada) passam a ler `p.type` e `qa.type`, e o `toChatMessage` escreve `bot: true` no autor e no autor da citação quando é bot. A edição e a exclusão já recusam a mensagem do bot com `mensagem_de_outra_pessoa`, porque só o autor pode e o bot não tem sessão; o CA3 prova.
- **Mensagem do pedido apagada**: a resposta cita assim mesmo, e a citação sai como `apagada`, como qualquer citação.
- **BFF num módulo `server-only` novo, `src/server/agent-requests.ts`**: `dispatchRequests(pedidos, { texto, fuso })` lê o membro com `getSessionState()` (cacheado por requisição), dispara em paralelo com `AbortSignal.timeout(DISPATCH_TIMEOUT_MS)`, recusa pela API do chat com `callChatApi` e devolve os recusados. A Server Action só o chama quando `pedidos` não está vazio.
- **Fuso do navegador pelo campo**: o `MessageComposer` põe `Intl.DateTimeFormat().resolvedOptions().timeZone` num campo oculto `fuso`; sem ele, ou inválido, vale `DEFAULT_TIME_ZONE` (`America/Sao_Paulo`, o fuso do produto). Ler o fuso de um cabeçalho exigiria a PaaS, que está em aberto no HLD.
- **Variáveis do `web`**: `AGENTS_URL` (`z.url()`) e `SERVICE_TOKEN` (`z.string().min(1)`) no `src/server/config.ts`, no `compose.yaml` (`http://agents:3002` e o mesmo token falso do `agents`) e no `.env.example`. O `agents` já tem as dele desde a T01.
- **Avisos do agente generalizados**: o estado `agentNotices` da T03 passa de `Record<string, AgentRef[]>` para `Record<string, AgentNotice[]>`, com `AgentNotice = { tipo: "desconectado" | "nao_recebido" | "limite"; agente: AgentRef }`. O de desconectado continua no `AgentDisconnectedNotice`; os outros dois, no `AgentRequestError`. Textos, ícones e classes saem do `get_design_context` dos frames; a validação visual nos dois temas é da definição de pronto.
- **`AgentText` como dados**: `parseAgentText(text)` em `src/lib/agent-text.ts` separa as linhas em blocos (cabeçalho `#`, lista `-`/`*`/`1.`, tabela por linhas que começam com `|`, parágrafo nas demais, separados por linha vazia), e o componente desenha cada bloco com elementos React e texto puro. Sem markdown completo nem biblioteca: o agente da F1-08 responde em parágrafos, e os blocos cobrem o que o design system define.
- **Testes de navegador ficam para a fatia 7**, como a spec divide; o `compose.yaml` não muda o `AGENTS_ENV` aqui.
- **Bibliotecas novas**: `litellm>=1.84` e `redis` nas dependências do `agents`; `fakeredis` nas de desenvolvimento (o `respx` e o `httpx` vêm da T01). O mínimo do `litellm` também deixa de fora as versões comprometidas de março de 2026 (aviso de segurança do ADK).

## Arquivos e interfaces

Os quatro blocos abaixo podem ser implementados em paralelo; o contrato acima é a fronteira entre eles.

**`agents`**

- `pyproject.toml` e `uv.lock`: `litellm>=1.84` e `redis` nas dependências; `fakeredis` nas de desenvolvimento.
- `src/agents_service/errors.py`: `AppError(code, status, message, details=None)`; `ErrorCode` (`Literal` com os seis códigos); `ErrorBody` (Pydantic, para o OpenAPI); `install_error_handlers(app)`.
- `src/agents_service/service_auth.py`: `require_service` (dependência do FastAPI que lê o Bearer e compara com o `SERVICE_TOKEN`; recusa com `AppError('credencial_invalida', 401)`).
- `src/agents_service/rate_limit.py`: `REQUESTS_PER_MINUTE = 10`, `REDIS_TIMEOUT_S = 1.0`; `RateLimiter(redis, now=time.time)` com `async check(person_id) -> int | None` (`None` quando permitido; senão os segundos restantes); `create_redis(url) -> Redis`.
- `src/agents_service/models.py`: `MAX_OUTPUT_TOKENS = 500`, `MODEL_TIMEOUT_S = 20.0`, `ECHO_REPLY`; `EchoLlm(BaseLlm)`; `build_model(settings) -> BaseLlm`; `UnknownPrice`; `request_cost(model_name, prompt_tokens, completion_tokens) -> float`.
- `src/agents_service/agents/assistente/agent.py`: `INSTRUCTION`, `build_agent(model) -> LlmAgent` (sem ferramentas, com o `generate_content_config`), `build_app(model) -> App`, e o `__getattr__` que monta `root_agent` e `app` sob demanda.
- `src/agents_service/agents/assistente/__init__.py`: `from . import agent`.
- `src/agents_service/catalog.py`: `APP_BUILDERS`.
- `src/agents_service/pedidos.py`: `Solicitante` e `PedidoIn` (Pydantic, `extra="forbid"`, com a validação do fuso por `zoneinfo`); `router` com `POST /v1/pedidos` (`status_code=202`, `responses` 400, 401, 404, 429, 503 com `ErrorBody`).
- `src/agents_service/attendance.py`: `COST_CEILING_USD = 0.01`, `FAILED_REPLY`; `Outcome` (desfecho, motivo, custo); `Attendant(runners, chat_api, model_name, cost_of=request_cost, model_timeout_s=MODEL_TIMEOUT_S)` com `async attend(pedido: PedidoIn) -> None` (roda, confere o teto, grava e registra o log); `Dispatcher` com `submit(coro)`, `async drain()` e `async cancel_all()`.
- `src/agents_service/chat_api.py`: `MESSAGE_TEXT_MAX = 4000`; `async post_reply(request_id, texto, desfecho) -> None`, que levanta `ChatApiError` fora de 2xx (o 409 com `code == "pedido_encerrado"`).
- `src/agents_service/main.py`: o `lifespan` cria o Redis, o `RateLimiter`, o modelo, os `Runner`s (um por `APP_BUILDERS`), o `Attendant` e o `Dispatcher`, guardados em `app.state`, e fecha tudo no fim (cancela os atendimentos, fecha o Redis e o cliente); `create_app` inclui o `router` e os handlers de erro.
- `openapi.json`: regravado com `uv run openapi`.
- `tests/conftest.py`: o Redis falso (`fakeredis.aioredis`) injetado no `lifespan`, a rota `POST /v1/bot/pedidos/{id}/resposta` do `respx` respondendo 201, e o modelo falso de teste (`ScriptedLlm`: responde, levanta, demora ou informa uso).
- `tests/test_pedidos.py`, `tests/test_rate_limit.py`, `tests/test_attendance.py`, `tests/test_attendance_logs.py`, `tests/test_models.py`, `tests/agents/assistente/test_agent.py`: os casos dos CA1, CA2 e CA6.

**`chat-api`**

- `migrations/1790000000011-BotActions.ts`: classe `BotActions1790000000011`, com a tabela, as chaves e a restrição à mão; registrada em `src/database/data-source.ts`.
- `src/database/entities/bot-action.entity.ts`: `BotActionEntity`, com `BOT_ACTION_TYPES` (a lista de origem do `@Check`) e o tipo `BotActionType`.
- `src/agents/agent-requests.service.ts` (da T03): `closeIn(manager, id, estado: 'respondido' | 'falhou' | 'cancelado'): Promise<'fechado' | 'encerrado' | 'inexistente'>`, sobre o mesmo `UPDATE` condicional e a mesma expiração do `close`.
- `src/agents/agents.module.ts`: exporta `BotGuard` e `AgentRequestsService`; `TypeOrmModule.forFeature` ganha `BotActionEntity`.
- `src/conversations/bot-replies.schemas.ts`: `botReplySchema` (`z.object({ texto: z.string().trim().min(1).max(MESSAGE_TEXT_MAX), desfecho: z.enum(['respondido', 'falhou']) }).strict()`) e `BotReplyDto`.
- `src/conversations/bot-replies.service.ts`: `BotRepliesService.reply(requestId, dto): Promise<{ message: ChatMessage; created: boolean }>`, com a transação descrita em "Decisões" e a publicação de `mensagem_criada` depois do commit, só quando `created`.
- `src/conversations/bot-replies.controller.ts`: `@Controller('bot/pedidos')`, `@ApiTags('bot')`, `@ApiBearerAuth('bot')`, `@Public()`, `@UseGuards(BotGuard)`; `@Post(':id/resposta') @HttpCode(201) reply(@Param('id') id, @Body({ schema: botReplySchema }) body)`.
- `src/conversations/read-counts.ts`: `addMessageCounts(manager, conversationId, personIds, mentionedIds): Promise<Map<string, ReadCounts>>`, tirado do `MessagesService.send`.
- `src/conversations/messages.service.ts`: o `send` usa o `addMessageCounts`; as consultas leem `p.type` e `qa.type`; `toChatMessage` e `toQuote` escrevem `bot: true`; `toChatMessage`, `messageById` (como `MessageReader.byId`, ou exportados) ficam disponíveis ao `BotRepliesService`.
- `src/conversations/conversations.module.ts`: registra `BotRepliesController` e `BotRepliesService`.
- `src/openapi/document.ts`: `set('/v1/bot/pedidos/{id}/resposta', 'post', { 201, 400, 401, 404, 409 }, corpo)`, com a resposta 201 sendo a mensagem.
- `openapi.json`: regravado com `pnpm openapi`.
- `test/support/test-app.ts`: helper `openRequest(...)` (envia a mensagem que menciona o bot conectado e devolve o pedido) e `botReply(id, body, token?)`.
- `test/respostas-do-bot.e2e-spec.ts`: os casos do CA3.

**`web`**

- `src/server/config.ts`: `AGENTS_URL` e `SERVICE_TOKEN`.
- `src/server/agent-requests.ts` (`server-only`): `DISPATCH_TIMEOUT_MS = 3000`, `DEFAULT_TIME_ZONE`; tipos `OpenedRequest` (da resposta do envio) e `RefusedRequest { id, agente: { id, nome, usuario }, motivo }`; `dispatchRequests(pedidos, { texto, fuso }): Promise<RefusedRequest[]>`. `src/server/agent-requests.test.ts`.
- `src/lib/schemas.ts`: `sendMessageSchema` ganha `fuso` opcional.
- `src/app/actions/conversations.ts`: `SendMessageState` `sent` ganha `pedidosRecusados: RefusedRequest[]`; a action chama `dispatchRequests` quando há `pedidos`. `conversations.test.ts`.
- `src/lib/agent-text.ts`: `AgentBlock` (`heading`, `list`, `table`, `paragraph`) e `parseAgentText(text): AgentBlock[]`. `agent-text.test.ts`.
- `src/app/components/agent/agent-text.tsx`: `AgentText({ text })`. `agent-text.test.tsx`.
- `src/app/components/agent/agent-request-error.tsx`: `AgentRequestError({ tipo: "nao_recebido" | "limite", agent })`. `agent-request-error.test.tsx`.
- `src/lib/agents.ts` (da T02 e T03): tipo `AgentNotice`.
- `src/app/components/conversation/message-list.tsx`: a mensagem com `autor.bot` usa `AgentAvatar`, `AgentTag` e `AgentText`, e as ações só Citar e Copiar texto; `agentNotices` passa a `Record<string, AgentNotice[]>` e desenha `AgentDisconnectedNotice` ou `AgentRequestError` por tipo.
- `src/app/components/conversation/conversation-pane.tsx`: o `onSent` junta `agentesDesconectados` e `pedidosRecusados` em `AgentNotice[]` por id de mensagem.
- `src/app/components/conversation/message-composer.tsx`: o campo oculto `fuso`; `onSent(message, notices)`.
- `.env.example`: `AGENTS_URL` e `SERVICE_TOKEN`, com valores falsos.

**Compose**

- `compose.yaml`: no `web`, `AGENTS_URL: http://agents:3002` e `SERVICE_TOKEN: service-token-falso-de-desenvolvimento` (o mesmo do `agents`).

## Testes existentes que mudam

- `apps/agents/tests/conftest.py`: ganha o Redis falso, a rota de resposta no `respx` e o modelo falso, porque o `lifespan` passa a criar o Redis e os `Runner`s.
- `apps/agents/tests/test_openapi.py`: sem mudança no teste; o snapshot muda com a rota nova e o corpo de erro.
- `apps/agents/tests/test_health.py`: sem mudança de comportamento; passa a subir com o Redis falso do `conftest.py`.
- `apps/chat-api/test/openapi.e2e-spec.ts`: a lista de caminhos ganha `/v1/bot/pedidos/{id}/resposta`, porque a rota é nova.
- `apps/web/src/app/actions/conversations.test.ts`: o estado `sent` ganha `pedidosRecusados`, e o mock do `@/server/agent-requests` entra.
- `apps/web/src/app/components/conversation/message-composer.test.tsx`, `conversation-pane.test.tsx` e `message-list.test.tsx`: o `onSent` e o `agentNotices` passam a levar `AgentNotice[]`, porque os avisos da T03 se generalizam.

## Mudança de dados

Nenhuma. A tabela `bot_actions` nasce vazia, e as mensagens antigas não têm autor bot.

## Documentos atualizados

- `docs/lld.md`, seção "Integrações externas", "Contadores (Redis)": o formato da chave, o pedido negado que também conta, os segundos de 1 a 60, o teto do pedido comum conferido em memória (sem a operação "Somar custo") e o tempo limite do cliente do Redis.
- `docs/lld.md`, seção "Integrações externas", "Provedor do modelo (LiteLLM)": o custo pelo `cost_per_token`, o modelo sem preço como teto atingido e as novas tentativas desligadas.
- `docs/lld.md`, seção "Erros": quem traduz as exceções no Serviço de agentes, o `servico_indisponivel` (503) com o Redis fora, todo não-202/429 como não recebido, e a recusa com `pedido_encerrado` que esconde o aviso.
- `docs/lld.md`, seção "Logs": os campos e os níveis do fim do pedido a agente.
- `docs/lld.md`, seção "Dados", linha das ações de bot: a mensagem que a ação aponta e o tipo imposto pelo banco.
- `docs/lld.md`, seção "Interfaces", formato da mensagem: a marca `bot` também no autor da citação.
- `docs/lld.md`, seção "Interfaces", linhas do envio no BFF, de `POST /v1/bot/pedidos/:id/resposta` e de `POST /v1/pedidos`: o disparo em paralelo com o membro da sessão e o fuso, a resposta 201 e a repetição conferida antes do estado, a ordem das conferências, o 202 sem corpo e os erros 400 e 503.
- `docs/lld.md`, seção "Pedido ao agente", "Resposta": os destinatários das não lidas, a transação com a trava do pedido, o relógio da API, a citação da mensagem apagada e a mensagem do bot que ninguém edita nem apaga.
- `docs/lld.md`, seção "Limite de pedidos e teto de custo": o 503 com o Redis fora e o modelo sem preço como teto.
- `docs/lld.md`, seção "Processos de segundo plano", linha do atendimento: o cancelamento na parada do processo.
- `docs/lld.md`, seção "Cliente", "Agentes no cliente": os avisos de não recebeu e de limite vindos dos pedidos recusados, e a mensagem do bot com o `AgentText` e só Citar e Copiar.
- `docs/lld.md`, seção "Valores e configuração": os nomes e os arquivos das constantes do limite, do teto, dos tempos limite do disparo e do modelo, a cópia do `tamanho da mensagem` no Serviço de agentes e a linha nova "Tempo limite do Redis no Serviço de agentes".
- `docs/lld.md`, seção "Questões em aberto": sai "Quem traduz exceção em resposta no Serviço de agentes".
- `docs/hld.md`: nenhuma mudança (a seção 6.3 já descreve o caminho).
