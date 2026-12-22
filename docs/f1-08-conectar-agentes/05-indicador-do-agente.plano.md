# Plano da F08-T05: Indicador do agente

Tarefa: [issue #146](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/146) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** teste HTTP

**Cenário:** Dado o `@assistente` conectado e um canal público com 16 membros (acima do `limite de membros para o "digitando"`), quando Ana envia uma mensagem que o menciona, então, depois do commit, cada membro recebe ao vivo `agente_respondendo` com a conversa, o `pedido_id` da resposta do envio, o agente (id da linha do bot, nome e @usuário) e `respondendo: true`, e Ana também recebe, em todas as abas. Dado um canal privado, quem não participa não recebe. Dado o pedido aberto, quando ele fecha pela recusa (`nao_recebido`), pela resposta do bot (`respondido` ou `falhou`, depois do `mensagem_criada` da resposta) ou pela expiração gravada numa consulta (recusa ou resposta de pedido vencido, com o relógio injetado adiantado além da `validade do identificador de pedido`, mesmo respondendo `pedido_encerrado`), então os mesmos participantes recebem `agente_respondendo` com `respondendo: false` e o mesmo `pedido_id`; a transição que chega depois e não fecha nada não publica. Quando alguém reconecta informando o último evento, o `agente_respondendo` não é reposto. Quando um participante lê `GET /v1/conversas/:id` com o pedido aberto, recebe `agentes_respondendo` com um item (`pedido_id` e o agente); com dois bots mencionados, dois itens, do pedido mais antigo ao mais novo; com o pedido fechado, a lista vazia; com o pedido vencido, a lista vazia, o pedido gravado `expirado` e o `agente_respondendo` falso publicado. A conversa sem pedido traz a lista vazia, e a de outra pessoa continua `conversa_inexistente`.

**Teste previsto:** e2e da API, `test/agente-respondendo.e2e-spec.ts`, "a abertura publica respondendo verdadeiro a todos os participantes, inclusive acima do limite do digitando", "quem pediu recebe em todas as abas e quem não participa do canal privado não recebe", "a recusa publica respondendo falso", "a resposta do bot publica respondendo falso depois da mensagem", "a expiração na recusa e na resposta publica respondendo falso", "a transição que não fecha nada não publica", "não entra na reposição", "a leitura da conversa traz agentes_respondendo", "a leitura grava a expiração e publica respondendo falso"; unidade do pacote, `packages/chat-events/src/index.spec.ts`, "valida agente_respondendo e o trata como só ao vivo".

### CA2

**Marca:** teste de unidade

**Cenário:** Dado a conversa aberta no `web` com `agentes_respondendo` trazendo o Assistente, quando a tela monta, então a linha do "digitando" (o `TypingIndicator`, acima do campo de mensagem) mostra "Assistente está digitando…". Dado a conversa sem pedido, quando chega `agente_respondendo` verdadeiro dela, então o texto aparece; o de outra conversa não muda nada. Quando chega o falso do mesmo `pedido_id`, ou a `mensagem_criada` de uma mensagem do Assistente (`autor.bot`) na conversa, ou passam 2 minutos (`AGENT_REQUEST_VALIDITY_MS`, relógio falso) desde que o cliente soube do pedido, então o texto some. Com uma pessoa digitando e o agente respondendo, a linha mostra o texto do agente; quando o agente termina, volta o aviso da pessoa. Quando a página relê a conversa (nova `agentes_respondendo`, como na reconexão), os pedidos da conversa passam a ser os da leitura. A forma da linha nos dois temas é conferida pela validação visual da definição de pronto, contra os frames "Agente digitando" (`192:51184`, `192:51497`).

**Teste previsto:** Vitest, `src/lib/agent-activity.test.ts`, "começa, para e expira por pedido", "a mensagem do bot tira os pedidos do agente", "a leitura troca os pedidos da conversa", "texto de um, dois e mais agentes"; Vitest e Testing Library, `src/app/components/conversation/conversation-pane-agents.test.tsx`, "mostra o indicador da leitura da conversa", "o evento verdadeiro mostra e o falso esconde", "a mensagem do bot esconde", "some aos 2 minutos", "o agente toma o lugar do digitando das pessoas", "evento de outra conversa não muda nada".

### CA3

**Marca:** teste de unidade

**Cenário:** Dado a conversa aberta, quando o indicador aparece, então o texto "Assistente está digitando…" está dentro da região `role="status"` com `aria-live="polite"` do `TypingIndicator`. Quando chega pelo evento a `mensagem_criada` de uma mensagem do Assistente na conversa aberta, então uma segunda região educada, só para leitor de tela, passa a dizer "Assistente respondeu."; a mensagem de uma pessoa, a própria mensagem enviada e a página anterior do histórico não anunciam nada; um novo indicador esvazia a região, para a próxima resposta ser anunciada de novo.

**Teste previsto:** Vitest e Testing Library, `src/app/components/conversation/conversation-pane-agents.test.tsx`, "o indicador fica na região educada", "anuncia a chegada da resposta do agente" e "mensagem de pessoa não anuncia".

### CA4

**Marca:** teste HTTP

**Cenário:** Dado o código da tarefa, quando o teste do snapshot roda, então `apps/chat-api/openapi.json` traz a resposta 200 de `GET /v1/conversas/{id}` com `agentes_respondendo`, e os erros 401 e 404, e bate com o código. Os E2E da `chat-api` e os Vitest do `web` pedidos pelo critério são os dos CA1 a CA3.

**Teste previsto:** e2e da API, `test/openapi.e2e-spec.ts`, "o openapi.json gravado bate com o contrato do código" (sem mudança no teste; o snapshot é regravado com `pnpm openapi`).

## Contrato

### agente_respondendo · servidor → cliente · novo

| Item | O que descreve |
| --- | --- |
| Quem recebe | Os participantes da conversa do pedido, por `ConversationAccessService.participantIds` (no canal público, todos os membros; o bot nunca), quem pediu inclusive, em todas as abas. Sem o `limite de membros para o "digitando"`. Só ao vivo: `isLiveOnly('agente_respondendo')` é verdadeiro, e o evento não entra nos eventos de reconexão |
| Autenticação | A da conexão, pela sessão do handshake |
| Carga | `{ conversa_id: string, pedido_id: string, agente: { id: string, nome: string, usuario: string }, respondendo: boolean }`, todos obrigatórios. `agente.id` é o da linha do bot, o mesmo do `autor` e das `mencoes` |
| Confirmação | Nenhuma (servidor → cliente) |
| Erros | Nenhum. A falha de publicação vai para o log em warn e não desfaz a transição |

Sai depois do commit: verdadeiro na abertura (envio que menciona o bot conectado); falso em toda saída de `aberto` (recusa, resposta do bot, expiração gravada por qualquer consulta e, na fatia 6, a desconexão).

### GET /v1/conversas/:id · API do chat · alterada

Só muda a resposta de sucesso. Antes: 200 com a conversa (`id`, `tipo`, `nome`, os campos da conversa direta e, no canal privado, `participantes`). Depois: a mesma conversa com `agentes_respondendo: { pedido_id: string, agente: { id: string, nome: string, usuario: string } }[]`, sempre presente, vazia quando ninguém responde, do pedido mais antigo ao mais novo, só com pedidos abertos e dentro da validade. O snapshot passa a descrever a resposta 200 (com `agentes_respondendo`), o 401 `sessao_invalida` e o 404 `conversa_inexistente`, que a rota já devolvia.

### agent_requests · chat · alterada

- Índice novo: `IDX_agent_requests_conversation_open` em (`conversation_id`, `created_at`) `WHERE state = 'aberto'`, para a leitura de `agentes_respondendo` e a expiração por conversa. Declarado com `@Index` na entidade e criado na migração `1790000000012-AgentRequestsOpenByConversation.ts`.
- Colunas, chaves e restrições: sem mudança.

## Verificação do contrato

- `agente_respondendo` verdadeiro na abertura, aos participantes, acima do limite do "digitando", a quem pediu e sem quem não participa: CA1.
- `agente_respondendo` falso na recusa, na resposta do bot e na expiração; nenhum evento na transição que não fecha: CA1.
- `agente_respondendo` só ao vivo, fora da reposição: CA1.
- Carga validada pelo schema do pacote: CA1 (teste do pacote).
- `GET /v1/conversas/:id` com `agentes_respondendo` (aberto, dois bots, fechado, vencido, vazio) e o 404 de conversa alheia: CA1; o 401 é o guard de sessão de sempre, sem caso próprio.
- Resposta 200 no snapshot: CA4.
- `IDX_agent_requests_conversation_open`: índice sem efeito observável; a migração é conferida no fim da tarefa.
- O falso da desconexão é provado pela fatia 6, que publica pelo mesmo ponto.

## Decisões

- **Nada fica em aberto.** As decisões abaixo que a spec e o LLD não fixavam foram tomadas com a opção recomendada (execução contínua).
- **Bloqueio pela #145 considerado resolvido**: a F08-T04 está sendo implementada conforme `04-atendimento.plano.md`, e este plano parte do código descrito nele (`BotRepliesService`, `closeIn`, `CloseResult`, a migração `1790000000011`). A implementação começa depois de a T04 estar na branch.
- **`pedido_id` na carga e nos itens da leitura**: o cliente acompanha cada pedido; sem ele, o falso de um de dois pedidos ao mesmo agente na mesma conversa apagaria o indicador do outro.
- **Agente com nome e @usuário**: o texto do Figma usa o nome ("Assistente está digitando…"), e o @usuário mantém a forma do `agente_atualizado`; o cliente não precisa da lista de agentes para escrever o texto.
- **Quem pediu também recebe**, ao contrário do "digitando", que nunca vai a quem digita: quem pediu é quem mais espera a resposta (história 10 da spec).
- **Expiração publica o falso**, em qualquer consulta que a grava, inclusive a que responde `pedido_encerrado`: o LLD diz que a expiração conta como fechamento, e cada fechamento publica o falso. O LLD foi atualizado.
- **A leitura grava a expiração da conversa antes de ler**: um `UPDATE ... SET state = 'expirado' WHERE conversation_id = $1 AND state = 'aberto' AND created_at <= $validade RETURNING ...`, seguido da leitura dos abertos com o nome e o @usuário do bot. Assim a lista nunca traz pedido vencido, e o falso deles sai depois.
- **Um ponto só publica** (`AgentActivityPublisher`, em `src/agents/`): `started` na abertura e `stopped` nos fechamentos. A recusa e a leitura publicam dentro do `AgentRequestsService` (cada uma é um comando sem transação de fora); a resposta do bot publica no `BotRepliesService`, depois do commit e depois do `mensagem_criada`; a fatia 6 usa o mesmo `stopped`.
- **`closeIn` e o fechamento devolvem o que pararam**: `CloseResult` (da T04) continua como está, e `closeWith` passa a devolver `CloseOutcome = { result: CloseResult; stopped: StoppedRequest | null }`, com `stopped` preenchido quando a chamada tirou o pedido de `aberto` (fechou ou gravou a expiração). Os `UPDATE` passam a devolver `conversation_id` e o bot (`UPDATE ... FROM people`), para o evento não precisar de outra leitura.
- **Participação num módulo próprio**: `ConversationAccessService` sai do `ConversationsModule` para o `ParticipationModule` (`src/conversations/participation.module.ts`), importado pelo `ConversationsModule` e pelo `AgentsModule`. O publicador precisa dos participantes, e importar o `ConversationsModule` no `AgentsModule` criaria um ciclo (o de conversas já importa o de agentes). O arquivo do serviço não muda.
- **Destinatários na abertura**: os mesmos do `mensagem_criada` do envio (`everyone` mais o autor), passados ao `started`, sem nova consulta; no `stopped`, o publicador lê a conversa e chama `participantIds`.
- **Ordem na resposta do bot**: `mensagem_criada` antes do falso, para a tela já ter a resposta quando o indicador some.
- **Índice parcial por conversa**, anunciado pelo plano da T03: a leitura roda a cada abertura de conversa e precisa só dos abertos.
- **Resposta 200 de `GET /v1/conversas/{id}` no snapshot**: hoje a rota não tem schema de resposta no `document.ts`; o critério pede o snapshot, e o campo novo só fica no contrato se a resposta for descrita.
- **Validade contada no cliente desde que ele soube do pedido** (evento ou leitura), e não do `created_at`: o relógio do navegador pode divergir do da API, e o sumiço aos 2 minutos é só a rede de segurança. O LLD foi atualizado.
- **A leitura troca os pedidos da conversa**: a casca relê a página a cada conexão (`RealtimeConnection`, `router.refresh()`), e o painel, ao receber `agentes_respondendo` novo, substitui os pedidos daquela conversa, que é como o evento perdido durante a queda é corrigido. O LLD foi atualizado.
- **A mensagem do bot tira todos os pedidos daquele agente na conversa**: ela não diz qual pedido responde (cita a mensagem, não o pedido); com dois pedidos ao mesmo agente, o indicador do segundo pode sumir antes, e a resposta dele chega em segundos.
- **O agente toma o lugar do aviso das pessoas** enquanto responde: o frame mostra uma linha só, e o aviso das pessoas volta sozinho (dura `tempo para o "digitando" sumir`). O LLD foi atualizado.
- **Texto com mais de um agente**: "A e B estão digitando…" e "Há N agentes digitando…", no padrão do aviso das pessoas; na F1-08 só existe o Assistente. O texto de um agente e o espaçamento da linha saem do `get_design_context` do frame `192:51184` (node `192:51495`), no fluxo "Do Figma para o código"; o componente continua o `TypingIndicator`, que só recebe o texto.
- **Anúncio da resposta numa segunda região educada, só para leitor de tela** (`sr-only`), com "<nome> respondeu.": o Figma não desenha texto visível para isso, e pôr o anúncio na linha do "digitando" o mostraria na tela. Só a `mensagem_criada` de bot na conversa aberta anuncia; o histórico e a própria mensagem não.
- **Constante copiada no `web`**: `AGENT_REQUEST_VALIDITY_MS` em `apps/web/src/lib/agent-activity.ts`, como o LLD prevê (projetos independentes, ADR 0017).
- **Testes de navegador ficam para a fatia 7**, como a spec divide.

## Arquivos e interfaces

Os três blocos podem ser implementados em paralelo; o contrato acima é a fronteira. O `chat-events` vem primeiro (ou junto), porque os outros dois importam o schema.

**`packages/chat-events`**

- `src/index.ts`: `eventDataSchemas.agente_respondendo` (`z.object({ conversa_id, pedido_id, agente: z.object({ id, nome, usuario }), respondendo: z.boolean() })`); o tipo `agente_respondendo` nas duas uniões (`chatEventSchema` e `chatEventDraftSchema`); `isLiveOnly` passa a devolver verdadeiro para ele.
- `src/index.spec.ts`: o caso do CA1.

**`chat-api`**

- `src/conversations/participation.module.ts`: `ParticipationModule` (`TypeOrmModule.forFeature([ConversationEntity, ConversationParticipantEntity])`, `AccountsModule`; provê e exporta `ConversationAccessService`).
- `src/conversations/conversations.module.ts`: importa o `ParticipationModule` e deixa de prover `ConversationAccessService`; reexporta o `ParticipationModule`.
- `src/agents/agent-activity.publisher.ts`: `RespondingAgent { pedido_id; agente: { id; nome; usuario } }`; `StoppedRequest { conversationId: string } & RespondingAgent`; `AgentActivityPublisher` com `started(conversationId: string, requests: OpenedRequest[], recipients: string[]): Promise<void>` e `stopped(requests: StoppedRequest[]): Promise<void>` (agrupa por conversa, lê a conversa e os participantes, `EventPublisher.publish`, falha em warn).
- `src/agents/agent-requests.service.ts`: `CloseOutcome`; `closeIn(manager, id, estado): Promise<CloseOutcome>`; a recusa publica o `stopped` depois do `UPDATE`, também antes de recusar com `pedido_encerrado`; `respondingIn(conversationId: string): Promise<RespondingAgent[]>` (expira os vencidos da conversa, publica o falso deles e lê os abertos).
- `src/agents/agents.module.ts`: importa o `ParticipationModule`; provê e exporta o `AgentActivityPublisher`.
- `src/conversations/messages.service.ts`: depois do `messageCreated` do envio, `activity.started(conversation.id, pedidos, destinatários)` quando há pedidos.
- `src/conversations/bot-replies.service.ts` (da T04): usa o `CloseOutcome` e, depois do commit e do `mensagem_criada`, publica `stopped`, inclusive quando grava a expiração e responde `pedido_encerrado`.
- `src/conversations/conversations.service.ts`: `ConversationDetail` ganha `agentes_respondendo: RespondingAgent[]`; `get` chama `agentRequests.respondingIn(conversation.id)`.
- `src/database/entities/agent-request.entity.ts`: `@Index('IDX_agent_requests_conversation_open', ['conversationId', 'createdAt'], { where: "state = 'aberto'" })`.
- `migrations/1790000000012-AgentRequestsOpenByConversation.ts`: o índice parcial; registrada em `src/database/data-source.ts`.
- `src/openapi/document.ts`: `set('/v1/conversas/{id}', 'get', { 200: conversa com agentes_respondendo, 401, 404 })`.
- `openapi.json`: regravado com `pnpm openapi`.
- `test/support/test-app.ts`: helper para abrir um pedido (envio que menciona o bot conectado), se o da T04 não servir.
- `test/agente-respondendo.e2e-spec.ts`: os casos do CA1.

**`web`**

- `src/lib/agent-activity.ts`: `AGENT_REQUEST_VALIDITY_MS = 120000`; `RespondingAgent`; `AgentActivityState = Record<string, Record<string, { agente; until: number }>>`; `replaceResponding(state, conversationId, items, now)`, `startResponding(state, conversationId, item, now)`, `stopResponding(state, conversationId, pedidoId)`, `stopAgent(state, conversationId, agentId)`, `pruneResponding(state, now)` (sem mudança, devolvem o mesmo estado) e `respondingText(state, conversationId): string | null`. `agent-activity.test.ts`.
- `src/lib/conversations.ts`: `ConversationDetail` ganha `agentes_respondendo: RespondingAgent[]`.
- `src/app/(logada)/conversas/[id]/page.tsx`: passa `initialResponding={detail.agentes_respondendo}` ao painel.
- `src/app/components/conversation/conversation-pane.tsx`: prop `initialResponding?: RespondingAgent[]` (padrão vazio); o estado dos pedidos, trocado a cada leitura nova; a inscrição em `agente_respondendo`; na `mensagem_criada` com `autor.bot`, `stopAgent` e o anúncio; a conferência de 1 em 1 segundo enquanto há pedido; `TypingIndicator` com `respondingText(...) ?? typingText(...)`; a região do anúncio.
- `src/app/components/conversation/agent-reply-announcement.tsx`: `AgentReplyAnnouncement({ text })`, `role="status"`, `aria-live="polite"`, `aria-atomic`, `sr-only`, sempre no DOM.
- `src/app/components/conversation/typing-indicator.tsx`: só o espaçamento, se o `get_design_context` do frame divergir.
- `src/app/components/conversation/conversation-pane-agents.test.tsx`: os casos dos CA2 e CA3.

## Testes existentes que mudam

- `apps/chat-api/test/openapi.e2e-spec.ts`: sem mudança no teste; o snapshot muda com a resposta 200 de `GET /v1/conversas/{id}`.
- `apps/chat-api/test/conversas.e2e-spec.ts` e `participacao.e2e-spec.ts`: as asserções que comparam a conversa inteira com `toEqual` ganham `agentes_respondendo: []`, porque a resposta passa a trazer o campo; o `participacao` continua obtendo o `ConversationAccessService` pelo `app.get`, agora vindo do `ParticipationModule`.
- `apps/chat-api/test/respostas-do-bot.e2e-spec.ts` (da T04): sem mudança de comportamento; os eventos novos são provados no arquivo novo.
- `packages/chat-events/src/index.spec.ts`: ganha o caso do evento novo.
- `apps/web`: nenhum muda de comportamento; o painel aceita a prop nova com padrão vazio.

## Mudança de dados

Nenhuma. O índice é criado sobre os dados que existem.

## Documentos atualizados

- `docs/lld.md`, seção "Interfaces", linha de `GET /v1/conversas/:id`: a forma de `agentes_respondendo`, a ordem, só os válidos, e a expiração gravada e publicada antes da leitura.
- `docs/lld.md`, seção "Interfaces", linha do evento `agente_respondendo`: `pedido_id` e o agente com nome e @usuário na carga, quem pediu e todas as abas recebem, um por participante e pedido, depois do commit.
- `docs/lld.md`, seção "Pedido ao agente", "Fechamento": a expiração gravada por qualquer consulta também publica o falso, mesmo com `pedido_encerrado`, depois do commit.
- `docs/lld.md`, seção "Cliente", "Agentes no cliente": pedidos por `pedido_id`, validade desde que o cliente soube, troca a cada leitura, a mensagem do bot tira os pedidos do agente, os textos com um, dois e mais agentes, o agente no lugar do aviso das pessoas e o anúncio "<nome> respondeu." numa segunda região educada.
- `docs/lld.md`, seção "Valores e configuração", linha "Validade do identificador de pedido": o nome e o arquivo da cópia no `web`.
- `docs/hld.md`: nenhuma mudança (a seção 6.3 já descreve o indicador).
