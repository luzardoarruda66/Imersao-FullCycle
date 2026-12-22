# Plano da F08-T03: Pedido na mensagem

Tarefa: [issue #144](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/144) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** revisão humana

**Cenário:** Quem revisa abre no Figma (`GXeHfkmxrSH9mGMHTweQSP`, página Telas, seção "Conversa") o frame novo `Conversa / Agente / Agente desconectado`, no padrão inline dos frames "Erro do agente: não recebeu" (`157:45398`, `196:52426`), em quatro variantes: com administrador e sem administrador, cada uma no tema claro e no escuro. Precisa encontrar, só abaixo da mensagem de quem enviou e com o @ como texto comum (sem destaque de menção), o texto "O Assistente não está conectado. Peça a Luiz Carlos ou Ana Souza." na variante com administrador e, na sem administrador, o texto que fala na operação, no tom do frame "Membro sem administradores" (`151:43444`). O frame é desenhado antes do primeiro commit de código da tarefa, e o PR cita os nodes criados.

### CA2

**Marca:** teste HTTP

**Cenário:** Dado o `@assistente` e o `@vendas` registrados e conectados, o `@relatorio` registrado e desconectado e um quarto agente fora do catálogo, quando um membro envia num canal público "@assistente e @vendas, oi", então a mensagem traz os dois em `mencoes`, com `bot: true`; nascem uma linha de menção e um pedido `aberto` para cada bot, com a mensagem, quem pediu e a conversa; nenhum contador de menção, não lida ou notificação é criado para os bots, e os outros membros só ganham a não lida de sempre. Quando o membro envia "@relatorio, oi" ou menciona o fora do catálogo, então o @ fica como texto (sem menção nem pedido), e só o `@relatorio` volta em `agentes_desconectados`. Quando menciona o `@assistente` num canal privado e numa conversa direta de que o bot não participa, então o pedido nasce do mesmo jeito. Quando edita a mensagem para tirar o `@assistente` ou acrescentar o `@vendas`, então nenhum pedido nasce nem muda, e a menção do bot gravada no envio continua. Dado o `@assistente` desconectado depois do envio, quando alguém lê o histórico, então a mensagem antiga continua com a menção e nenhum pedido ou aviso nasce.

**Teste previsto:** e2e da API, `test/pedidos.e2e-spec.ts`, "bot conectado ganha menção e pedido, sem contador nem notificação", "dois bots, dois pedidos", "bot desconectado fica texto e volta em agentes_desconectados", "bot fora do catálogo fica texto sem aviso", "menção a bot em canal privado e conversa direta", "edição não cria pedido nem tira a menção do bot" e "mensagem antiga com agente desconectado não gera pedido".

### CA3

**Marca:** teste HTTP

**Cenário:** Dado um pedido `aberto` de Ana, quando Ana pede `POST /v1/pedidos/:id/recusa` com `{motivo: "nao_recebido"}` (ou `"limite"`), então recebe 204 e o pedido fica `recusado`, com o motivo e o momento do fechamento; quando pede de novo, recebe `pedido_encerrado` (409) e nada muda. Quando duas recusas do mesmo pedido chegam juntas, uma recebe 204 e a outra 409. Quando Bia pede a recusa do pedido de Ana, ou alguém pede com um id que não existe ou não é UUID, recebe `pedido_inexistente` (404); com motivo fora da lista ou corpo fora do schema, `dados_invalidos` (400); sem sessão, `sessao_invalida` (401). Dado o relógio da API adiantado além da `validade do identificador de pedido`, quando Ana pede a recusa, então recebe `pedido_encerrado` e o pedido fica `expirado`, com o momento do fechamento; um segundo antes da validade, a recusa ainda vale. Dado o Banco do chat migrado, quando se grava um segundo pedido para a mesma (mensagem, bot), um motivo fora do recusado ou um pedido aberto com fechamento, então o banco recusa.

**Teste previsto:** e2e da API, `test/pedidos.e2e-spec.ts`, "recusa fecha o pedido com o motivo", "recusa repetida e simultânea: só a primeira vale", "recusa de pedido alheio, inexistente ou com id inválido", "recusa com corpo inválido", "pedido vencido expira na recusa (relógio injetado)" e "o banco recusa pedido repetido e estado incoerente".

### CA4

**Marca:** teste HTTP

**Cenário:** Dado o `@assistente` conectado e o `@relatorio` desconectado, quando Ana envia "@relatorio @assistente @relatorio", então a resposta é a mensagem com `pedidos` (um item, com o identificador de pedido e o `agente` com id da linha do bot, nome, @usuário e `catalogo_id`) e `agentes_desconectados` (o `@relatorio` uma vez, com id, nome e @usuário); quando ela reenvia com o mesmo `envio_id`, recebe a mesma mensagem com as duas listas vazias e nenhum pedido novo. Quando um membro pede `mencionaveis` em qualquer conversa (canal público, privado e direta), então a lista traz os participantes e o `@assistente` misturados na ordem por nome, cada um com `tipo` (`pessoa` ou `agente`) e `cargo` (o da pessoa, nulo no agente), sem o `@relatorio` nem o fora do catálogo, com a mesma busca e o mesmo limite de resultados. Quando os outros participantes recebem `mensagem_criada` ou leem o histórico, então `mencoes` traz o bot com `bot: true` e as pessoas sem a marca.

**Teste previsto:** e2e da API, `test/pedidos.e2e-spec.ts`, "o envio devolve pedidos e agentes_desconectados", "o reenvio devolve as listas vazias sem pedido novo" e "mencoes traz o bot no envio, no histórico e no evento"; `test/mencoes.e2e-spec.ts`, "mencionáveis trazem os agentes conectados em toda conversa, com tipo e cargo".

### CA5

**Marca:** teste de unidade

**Cenário:** Dado a lista de `@` aberta com uma pessoa e o `@assistente`, quando ela é desenhada, então o agente aparece com o `AgentAvatar` e a marca "Agente", e a pessoa com o avatar e o cargo, como nos frames "Lista de menções com Agente" (`182:47931`, `182:48226`); escolher o agente por teclado ou clique insere `@assistente `. Dado um envio cuja resposta traz o `@relatorio` em `agentes_desconectados`, quando a conversa mostra a mensagem, então aparece, só abaixo dela e só para quem enviou, "O Relatório não está conectado. Peça a Luiz Carlos ou Ana Souza." com os administradores do SWR (sem quem enviou); sem administrador no workspace, o texto do frame do CA1 que fala na operação; com quem enviou como único administrador, ou sem a lista, só "O Relatório não está conectado.". O aviso é anunciado numa região `aria-live` educada e some ao recarregar. A Server Action devolve `agentesDesconectados` junto da mensagem, e a rota do BFF de `mencionaveis` repassa `tipo` e `cargo`.

**Teste previsto:** Vitest, `src/app/components/conversation/message-composer-mentions.test.tsx`, "o agente aparece com o avatar e a marca Agente e pode ser escolhido"; `src/app/components/agent/agent-disconnected-notice.test.tsx`, "com administradores", "sem administrador" e "quem enviou é o único administrador ou a lista não carregou"; `src/app/components/conversation/conversation-pane.test.tsx`, "o aviso de agente desconectado aparece só abaixo da mensagem enviada"; `src/app/actions/conversations.test.ts`, "envio devolve os agentes desconectados"; `src/app/api/conversas/[id]/mencionaveis/route.test.ts`, "repassa tipo e cargo".

### CA6

**Marca:** revisão humana

**Cenário:** Quem revisa confere que o PR traz os e2e da `chat-api` dos CA2 a CA4 (inclusive as recusas simultâneas e a expiração com o `TestClock`), os Vitest do `web` dos CA5 e CA7, a migração `1790000000010-AgentRequests.ts` com as restrições escritas à mão, o `apps/chat-api/openapi.json` regravado (rota de recusa, os dois códigos novos e as respostas do envio e de `mencionaveis`), e que as conferências `chat-events`, `chat-api` e `web` da CI estão verdes (o `migration:check` e o teste de snapshot rodam na `chat-api`).

### CA7

**Marca:** teste de unidade

**Cenário:** Dado a lista de `@` aberta com a resposta de `mencionaveis` já carregada, quando chega `agente_atualizado` com o `@assistente` desconectado, então ele sai da lista; quando chega com o `@vendas` conectado e casando com a busca, então ele entra na ordem por nome; nos dois casos, sem nova chamada a `/api/conversas/:id/mencionaveis`. Dado um aviso de agente desconectado na tela, quando a lista de agentes do SWR muda os administradores, então o aviso mostra os nomes novos, sem chamada própria a `/api/agentes`.

**Teste previsto:** Vitest, `src/lib/mentions.test.ts`, "mentionChoices tira o agente desconectado e põe o conectado que casa com a busca"; `src/app/components/conversation/message-composer-mentions.test.tsx`, "agente_atualizado muda a lista de @ sem nova requisição"; `src/app/components/agent/agent-disconnected-notice.test.tsx`, "os administradores vêm do SWR, sem leitura própria".

## Contrato

### POST /v1/conversas/:id/mensagens · alterada

Muda só a resposta de sucesso. Antes: 201, a mensagem (`ChatMessage` do `chat-events`). Depois: 201, a mensagem com dois campos a mais, sempre presentes:

| Campo | Tipo | Observação |
| --- | --- | --- |
| `pedidos` | `{ id: string; agente: { id: string; nome: string; usuario: string; catalogo_id: string } }[]` | Um por bot conectado mencionado, na ordem do texto. `id` é o identificador de pedido; `agente.id` é o da linha do bot; `catalogo_id`, o id do agente no catálogo, que o BFF manda ao Serviço de agentes na fatia 4 |
| `agentes_desconectados` | `{ id: string; nome: string; usuario: string }[]` | Bots do catálogo desconectados mencionados, na ordem do texto, sem repetição; sem os fora do catálogo |

No reenvio com um `envio_id` já usado, as duas listas vêm vazias. Erros: os de hoje, sem código novo.

### Mensagem (`ChatMessage`) · alterada

Não é schema novo: o `chat-events` já aceita `mencoes[].bot` opcional (F08-T01). Antes: a API nunca o escrevia. Depois: `mencoes` traz os bots mencionados com `bot: true`; nas pessoas, a marca fica ausente. Vale no envio, no histórico, na edição e em `mensagem_criada` e `mensagem_editada`.

### GET /v1/conversas/:id/mencionaveis · alterada

Antes: 200 `{ pessoas: { id, nome, usuario }[] }`, só participantes. Depois: 200 `{ pessoas: { id, nome, usuario, tipo, cargo }[] }`, com `tipo` `pessoa` ou `agente` e `cargo` string ou nulo (sempre nulo no agente). Entram os bots conectados e no catálogo, em qualquer conversa, na mesma ordem por nome, com a mesma busca e dentro do mesmo limite. Erros: os de hoje.

### POST /v1/pedidos/:id/recusa · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Sessão (cookie `sid`); só quem pediu |
| Parâmetros de caminho e de consulta | `id`: string, obrigatório, o identificador de pedido. Fora do formato UUID é `pedido_inexistente`, e não `dados_invalidos` |
| Corpo da requisição | `{ motivo: "nao_recebido" \| "limite" }`, obrigatório, sem outros campos |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 204, sem corpo |
| Cabeçalhos de resposta | Nenhum |
| Erros | 400 `dados_invalidos` (corpo fora do schema); 401 `sessao_invalida`; 404 `pedido_inexistente` (não existe, é de outra pessoa ou id não é UUID); 409 `pedido_encerrado` (já fechado, ou vencido, que a consulta grava como `expirado`) |

### agent_requests · chat · nova

| Coluna | Tipo | Nulo | Padrão | Observação |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | não | — | O identificador de pedido (ADR 0011), UUID v7 gerado na aplicação |
| `message_id` | `uuid` | não | — | A mensagem que menciona o bot |
| `bot_id` | `uuid` | não | — | A linha do bot em `people` |
| `requester_id` | `uuid` | não | — | Quem pediu: o autor da mensagem |
| `conversation_id` | `uuid` | não | — | A conversa da mensagem; a resposta da fatia 4 vai para ela |
| `state` | `text` | não | `'aberto'` | `aberto`, `respondido`, `falhou`, `recusado`, `cancelado` ou `expirado` |
| `refusal_reason` | `text` | sim | — | `nao_recebido` ou `limite`; só no `recusado` |
| `created_at` | `timestamptz` | não | `now()` | Gravado com o mesmo momento da mensagem; a validade conta daqui |
| `closed_at` | `timestamptz` | sim | — | Momento da saída de `aberto`, pelo relógio da API |
| `updated_at` | `timestamptz` | não | `now()` | — |

- Chave primária: `id`.
- Única: `UQ_agent_requests_message_bot` em (`message_id`, `bot_id`).
- Chaves estrangeiras: `message_id` → `messages(id)` `ON DELETE CASCADE` (a mensagem só é apagada de forma lógica; a cascata vale para limpeza); `bot_id` → `people(id)` `ON DELETE CASCADE`; `requester_id` → `people(id)` `ON DELETE CASCADE`; `conversation_id` → `conversations(id)` `ON DELETE CASCADE`, como `mentions`.
- Índices: só os da chave e da única. As fatias 5 (`agentes_respondendo`, por conversa) e 6 (desconexão, por bot) acrescentam os parciais `WHERE state = 'aberto'` das consultas delas.
- `agent_requests_state_check`: `"state" IN ('aberto', 'respondido', 'falhou', 'recusado', 'cancelado', 'expirado')`.
- `agent_requests_reason_check`: `("state" = 'recusado') = ("refusal_reason" IS NOT NULL) AND ("refusal_reason" IS NULL OR "refusal_reason" IN ('nao_recebido', 'limite'))`.
- `agent_requests_closed_check`: `("state" = 'aberto') = ("closed_at" IS NULL)`.
- As três restrições são declaradas com `@Check` na entidade e escritas à mão na migração `1790000000010-AgentRequests.ts`.

### Códigos de erro · alterado

`ERROR_CODES` ganha `pedido_inexistente` e `pedido_encerrado`.

## Verificação do contrato

- Envio 201 com `pedidos` e `agentes_desconectados`, na ordem e sem repetição: CA4.
- Envio repetido com as listas vazias: CA4.
- `mencoes[].bot` no envio, no histórico e no evento: CA4; a menção que continua depois da edição: CA2.
- `mencionaveis` com agentes, `tipo` e `cargo`, em toda conversa: CA4.
- `POST /v1/pedidos/:id/recusa` 204: CA3.
- `POST /v1/pedidos/:id/recusa` 400 `dados_invalidos`, 401 `sessao_invalida`, 404 `pedido_inexistente` e 409 `pedido_encerrado` (fechado, simultâneo e vencido): CA3.
- `agent_requests`: `UQ_agent_requests_message_bot`, `agent_requests_reason_check`, `agent_requests_closed_check`: CA3; `agent_requests_state_check`: sem caso próprio, porque só a API escreve o estado e todo valor dela passa pelos casos do CA3; a migração é conferida no CA6.
- Pedido aberto com mensagem, quem pediu e conversa: CA2.
- Códigos novos no snapshot: CA6.

## Decisões

- **Nada fica em aberto.** As decisões abaixo que a spec não fixava foram tomadas com a opção recomendada, a pedido do usuário (execução contínua).
- **Bloqueios considerados resolvidos**: a #142 está na branch (planos e código da F08-T01 commitados) e a #143 está sendo implementada conforme o plano aprovado (`02-lista-e-conexao.plano.md`). Este plano parte do código descrito nele (`AGENTS_KEY`, `useAgentList`, `AgentAvatar`, `AgentList` com `administradores`), e a implementação começa depois de a T02 estar na branch.
- **A resposta do envio continua sendo a mensagem**, com `pedidos` e `agentes_desconectados` a mais, e não um envelope `{mensagem, ...}`: o `web` e os testes que leem a mensagem não mudam.
- **`catalogo_id` no item de `pedidos`**: o Serviço de agentes conhece o agente pelo id do catálogo (`agente_inexistente` quando não conhece), e o BFF da fatia 4 precisa dele para disparar; o `id` do agente continua o da linha do bot, como na T02.
- **Reenvio devolve as listas vazias**: o LLD diz que o reenvio não gera nada de novo, e devolver os pedidos faria o BFF disparar duas vezes o mesmo pedido, com duas chamadas ao modelo. O custo, o pedido que fica aberto até vencer quando o primeiro disparo se perdeu, é o que o ADR 0027 já aceita.
- **Bot fora do catálogo fica texto e não volta em `agentes_desconectados`**: o aviso manda pedir a um administrador, que não consegue conectá-lo.
- **Resolução única de @usuários**: uma consulta só traz os participantes (menos o autor) e os bots no catálogo cujo @ é candidato, e o `resolveMentions` roda sobre a união, para a regra da forma mais longa valer igual para pessoa e bot. O resultado se separa em menções de membros, bots conectados e bots desconectados.
- **Trava compartilhada nos bots conectados na transação do envio** (`SELECT ... FOR SHARE` das linhas dos bots, relendo `connected`): a desconexão da T02 (e a transação da fatia 6) espera o commit e então alcança o pedido novo; o bot que já tinha sido desconectado entre a resolução e a transação vai para `agentes_desconectados`, sem menção nem pedido.
- **Edição não toca as menções de bot**: o recálculo da edição passa a ler só as menções de membros (`JOIN people ... type = 'membro'`), então a linha de menção do bot nem sai nem entra. Assim a edição não cria nem cancela pedido e não mexe em contador, e um @ de bot acrescentado na edição fica texto (sem aviso, porque a edição devolve só a mensagem).
- **Exclusão** remove todas as menções, inclusive a do bot, como hoje, e não toca o pedido.
- **Marca `bot` só quando verdadeira**: `mencoes` traz `bot: true` no bot e nada na pessoa. O schema já a trata como opcional, e as asserções das menções de pessoas nos testes existentes não mudam. O `autor.bot` entra na fatia 4, com a mensagem de bot.
- **`mencionaveis` continua em `pessoas`**, com `tipo` e `cargo` em todo item: renomear a chave quebraria o `web` sem ganho. Agentes e pessoas dividem o mesmo limite e a mesma ordem, numa consulta só (`p.id = ANY(participantes) OR (p.type = 'bot' AND p.connected AND NOT p.out_of_catalog)`).
- **`agente_respondendo` não sai nesta fatia**: o evento e `agentes_respondendo` são da fatia 5, como a spec divide; o LLD já descreve a abertura com ele.
- **Validade pelo `Clock`**: as transições comparam `created_at` com `clock.now()` passado como parâmetro, nunca com o `now()` do banco, para o `TestClock` provar a expiração sem esperar. `created_at` do pedido é o mesmo momento da mensagem. Constante `AGENT_REQUEST_VALIDITY_MS` em `values.ts`.
- **Fechamento por `UPDATE` condicional num ponto só**, `AgentRequestsService.close(id, quem, estado, motivo?)`: `UPDATE ... SET state, refusal_reason, closed_at = $now WHERE id = $1 AND requester_id = $2 AND state = 'aberto' AND created_at > $now - validade RETURNING id`. Sem linha, uma leitura decide: não existe ou é de outra pessoa (404); aberto e vencido grava `expirado` com outro `UPDATE` condicional em `aberto` (409); fechado (409). As fatias 4 e 6 usam o mesmo serviço para `respondido`, `falhou` e `cancelado` (sem o filtro de quem pediu).
- **Id que não é UUID é `pedido_inexistente`**, como o `agente_inexistente` da T02 e o `pessoa_inexistente` do Perfil.
- **Rota de recusa no módulo `agents`** (`AgentRequestsController`, `@Controller('pedidos')`), com a criação do pedido no mesmo serviço; o `ConversationsModule` importa o `AgentsModule` para chamar `AgentRequestsService.openForMessage(manager, ...)` dentro da transação do envio. O `AgentsModule` não importa o de conversas, então não há ciclo.
- **Nomes das colunas em inglês e valores em português**, como em `people` e `conversations`; tabela `agent_requests`.
- **Lista de `@` ajustada no cliente** (`mentionChoices`), a partir da resposta da API e da lista de agentes do SWR (`AGENTS_KEY`), que o `agente_atualizado` já mantém pela T02: sai o agente que ficou desconectado, entra o conectado que casa com a busca. O composer lê a chave do SWR sem fetcher próprio (só o cache), para não haver leitura nova. Sem a lista, vale a resposta como veio.
- **Aviso de agente desconectado**: um por agente da lista, guardado na `ConversationPane` por id de mensagem (estado de tela, não gravado), desenhado pela `MessageList` abaixo da mensagem. Os nomes vêm de `administradores` do SWR, sem quem enviou, unidos com `Intl.ListFormat` (`pt-BR`, disjunção: "A", "A ou B", "A, B ou C"). Sem administrador no workspace, o texto da operação do frame do CA1; com quem enviou como único administrador, ou sem a lista, só a primeira frase, para não indicar ninguém errado. Região `role="status"`, educada, como pede a spec para os avisos do agente.
- **Componentes novos em `components/agent/`**: `AgentTag` (a marca "Agente", que a fatia 4 reusa na mensagem do bot) e `AgentDisconnectedNotice` (o aviso, no padrão inline que a fatia 4 estende com "não recebeu" e "limite"). Textos, ícones e classes saem do `get_design_context` dos frames do CA1 e de `182:47931`/`182:48226`; a validação visual nos dois temas é da definição de pronto.
- **Testes de navegador ficam para a fatia 7**, como a spec divide; o CA6 pede e2e da `chat-api` e Vitest.

## Arquivos e interfaces

**`chat-events`**: nada muda (o `mencoes[].bot` opcional já existe desde a T01).

**`chat-api`**

- `migrations/1790000000010-AgentRequests.ts`: classe `AgentRequests1790000000010`, com a tabela, as chaves e as três restrições à mão; registrada em `src/database/data-source.ts`.
- `src/database/entities/agent-request.entity.ts`: `AgentRequestEntity` com `AGENT_REQUEST_STATES` e `REFUSAL_REASONS` (as listas de origem dos `@Check`), tipos `AgentRequestState` e `RefusalReason`.
- `src/config/values.ts`: `AGENT_REQUEST_VALIDITY_MS = 2 * 60 * 1000`.
- `src/errors/app-error.ts`: `pedido_inexistente` e `pedido_encerrado` em `ERROR_CODES`.
- `src/agents/agent-requests.schemas.ts`: `refusalSchema` (`z.object({ motivo: z.enum(REFUSAL_REASONS) }).strict()`) e `RefusalDto`.
- `src/agents/agent-requests.service.ts`: `AgentRequestsService.openForMessage(manager, { messageId, conversationId, requesterId, createdAt, bots: BotRef[] }): Promise<OpenedRequest[]>` (insere um pedido por bot) e `AgentRequestsService.refuse(requesterId, id, motivo): Promise<void>`, sobre o `close` privado descrito em "Decisões". Tipos `BotRef { id, nome, usuario, catalogoId }` e `OpenedRequest { id, agente: { id, nome, usuario, catalogo_id } }`.
- `src/agents/agent-requests.controller.ts`: `@Controller('pedidos')`, `@ApiTags('pedidos')`; `@Post(':id/recusa') @HttpCode(204) refuse(@Param('id') id, @Body({ schema: refusalSchema }) body, @CurrentUser('id') personId)`.
- `src/agents/agents.module.ts`: registra `AgentRequestsController` e `AgentRequestsService`, `TypeOrmModule.forFeature([AgentRequestEntity])`, e exporta `AgentRequestsService`.
- `src/conversations/conversations.module.ts`: importa `AgentsModule`.
- `src/conversations/mentions.service.ts`: `resolve(participantIds, authorId, text): Promise<ResolvedMentions>`, com `ResolvedMentions { members: MentionRef[]; bots: BotRef[]; disconnected: AgentRef[] }`; `MentionRef` ganha `bot?: true`; `forMessages` lê `p.type` e marca os bots; `mentionable` devolve `MentionOption { id, nome, usuario, tipo: 'pessoa' | 'agente', cargo: string | null }` com os bots conectados.
- `src/conversations/messages.service.ts`: `send` devolve `SentMessage = ChatMessage & { pedidos: OpenedRequest[]; agentes_desconectados: AgentRef[] }`; na transação, relê com `FOR SHARE` os bots conectados, grava as menções de membros e de bots, chama `openForMessage` e passa só os membros a notificações e contadores; o reenvio devolve as listas vazias. `edit` lê só as menções de membros para o recálculo.
- `src/conversations/conversations.controller.ts`: `sendMessage` devolve o `SentMessage`.
- `src/openapi/document.ts`: `set('/v1/pedidos/{id}/recusa', 'post', {204, 400, 401, 404, 409}, corpo)`; resposta 201 do envio com os dois campos novos (sobre a mensagem, descrita como objeto aberto) e 200 de `mencionaveis` com o item `MentionOption`.
- `openapi.json`: regravado com `pnpm openapi`.
- `test/support/test-app.ts`: helper `connectAgent(usuario)` que liga `connected` no banco (ou pela rota da T02 com um administrador), junto do `registerCatalog`.
- `test/pedidos.e2e-spec.ts`: os casos dos CA2 a CA4. `test/mencoes.e2e-spec.ts`: o caso de `mencionaveis` do CA4.

**`web`**

- `src/lib/mentions.ts`: tipo `MentionOption { id, nome, usuario, tipo: "pessoa" | "agente", cargo: string | null }`; `mentionChoices(options, agents: AgentList | null | undefined, term): MentionOption[]`. `src/lib/mentions.test.ts`.
- `src/lib/agents.ts` (da T02): `disconnectedNoticeText(agentName, list, memberId): string`, com os três casos do aviso. `src/lib/agents.test.ts`: os casos.
- `src/server/conversations.ts`: `getMentionable` devolve `{ pessoas: MentionOption[] }`.
- `src/app/api/conversas/[id]/mencionaveis/route.ts`: repassa `id`, `nome`, `usuario`, `tipo` e `cargo`. `route.test.ts`.
- `src/app/actions/conversations.ts`: `SendMessageState` `sent` ganha `agentesDesconectados: { id, nome, usuario }[]`; `sendMessageAction` lê `agentes_desconectados` da resposta (os `pedidos` ficam para o BFF da fatia 4). `conversations.test.ts`.
- `src/app/components/agent/agent-tag.tsx`: `AgentTag`, a marca "Agente".
- `src/app/components/agent/agent-disconnected-notice.tsx`: `AgentDisconnectedNotice({ agent, memberId })`, que lê `AGENTS_KEY` do SWR e desenha o texto de `disconnectedNoticeText`. `agent-disconnected-notice.test.tsx`.
- `src/app/components/conversation/mention-list.tsx`: recebe `MentionOption[]`; o agente com `AgentAvatar` e `AgentTag`, a pessoa com o cargo, conforme os frames.
- `src/app/components/conversation/message-composer.tsx`: usa `MentionOption`, lê `AGENTS_KEY` do SWR e passa `mentionChoices` à lista; `onSent(message, agentesDesconectados)`.
- `src/app/components/conversation/conversation-pane.tsx`: estado `agentNotices: Record<string, AgentRef[]>`, preenchido no `onSent` e passado à `MessageList`; recebe `memberId` (já tem `currentMemberId`).
- `src/app/components/conversation/message-list.tsx`: prop `agentNotices?` e o `AgentDisconnectedNotice` abaixo da mensagem.

## Testes existentes que mudam

- `apps/chat-api/test/mencoes.e2e-spec.ts`: os casos de `mencionaveis` passam a esperar `tipo: 'pessoa'` e `cargo` em cada item, porque a resposta ganha os campos.
- `apps/chat-api/test/openapi.e2e-spec.ts`: a lista de caminhos ganha `/v1/pedidos/{id}/recusa`, porque a rota é nova.
- `apps/web/src/app/api/conversas/[id]/mencionaveis/route.test.ts`: a rota repassa `tipo` e `cargo`.
- `apps/web/src/app/components/conversation/message-composer-mentions.test.tsx` e `message-composer.test.tsx`: as respostas falsas de `mencionaveis` ganham `tipo` e `cargo`, e o `onSent` recebe os agentes desconectados.
- `apps/web/src/app/actions/conversations.test.ts`: o estado `sent` ganha `agentesDesconectados`.

## Mudança de dados

Nenhuma. A tabela nasce vazia; mensagens antigas que mencionavam o @ de um agente não ganham menção nem pedido, como pede o H6.

## Documentos atualizados

- `docs/lld.md`, seção "Concorrência e idempotência", alteração dos agentes na menção: bot fora do catálogo fica texto sem aviso; membros e bots no mesmo conjunto de @usuários; trava compartilhada dos bots conectados na transação; a edição não toca as menções de bot; a exclusão remove todas as menções sem tocar o pedido.
- `docs/lld.md`, seção "Interfaces", formato da mensagem: a marca `bot` só é escrita quando verdadeira.
- `docs/lld.md`, seção "Interfaces", linha `POST /v1/conversas/:id/mensagens`: a resposta continua sendo a mensagem, a forma de `pedidos` (com `catalogo_id`) e de `agentes_desconectados`, e o reenvio com as listas vazias.
- `docs/lld.md`, seção "Interfaces", linha `GET /v1/conversas/:id/mencionaveis`: sem os fora do catálogo, mesmo limite, chave `pessoas` mantida, `cargo` nulo no agente.
- `docs/lld.md`, seção "Interfaces", linha `POST /v1/pedidos/:id/recusa`: 204, id que não é UUID como `pedido_inexistente`, o vencido como `pedido_encerrado`, e `dados_invalidos`.
- `docs/lld.md`, seção "Pedido ao agente", "Validade": o relógio injetável, o `created_at` da mensagem e o vencido como `pedido_encerrado`.
- `docs/lld.md`, seção "Dados", linha dos pedidos: o motivo só no recusado e o fechamento vazio só no aberto, impostos pelo banco.
- `docs/lld.md`, seção "Valores e configuração", linha "Validade do identificador de pedido": a constante `AGENT_REQUEST_VALIDITY_MS`.
- `docs/lld.md`, seção "Cliente", "Agentes no cliente": os três casos do aviso de agente desconectado e a lista de `@` ajustada pela lista de agentes do SWR.
