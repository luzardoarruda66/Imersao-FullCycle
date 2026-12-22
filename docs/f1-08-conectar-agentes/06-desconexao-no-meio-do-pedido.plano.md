# Plano da F08-T06: Desconexão no meio do pedido

Tarefa: [issue #147](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/147) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** revisão humana

**Cenário:** Quem revisa abre no Figma (`GXeHfkmxrSH9mGMHTweQSP`, página Telas, seção "Conversa") o frame novo "Desconectado no meio do pedido", nos temas claro e escuro, ao lado dos frames "Mensagem do Agente" (`184:49825`, `184:50450`). Precisa encontrar, nos dois temas, a mensagem do bot com o `AgentAvatar`, o nome, a marca "Agente" e a citação da mensagem do pedido, e o texto "O Assistente foi desconectado e não vai responder a este pedido.". Os frames são desenhados antes do primeiro commit de código da tarefa, a partir dos frames "Mensagem do Agente" e com os componentes e as variáveis do arquivo. O PR cita os ids dos dois nodes novos, e a validação visual da definição de pronto compara a tela com eles.

### CA2

**Marca:** teste HTTP

**Cenário:** Dado o `@assistente` conectado e três pedidos abertos a ele: o de Ana num canal público com Ana, Bia e Caio, o de Bia numa conversa direta com Caio e um segundo de Ana no mesmo canal público. Quando o administrador desconecta o bot, então a rota responde 200 com `conectado: false` e os três pedidos ficam `cancelado`, com o momento do fechamento. O bot grava três mensagens, duas no canal e uma na conversa direta, e cada uma cita a mensagem do seu pedido, com o texto "O Assistente foi desconectado e não vai responder a este pedido." e `autor.bot`. Cada pedido ganha uma ação `aviso_desconexao` que aponta a sua mensagem. Cada participante soma uma não lida por aviso (quem pediu também), e nenhuma menção nem notificação nasce. Dado também um pedido que a resposta do bot já fechou e um pedido vencido (relógio injetado além da `validade do identificador de pedido`): o primeiro continua `respondido`, o segundo passa a `expirado`, e nenhum dos dois ganha aviso. Quando o administrador desconecta de novo, nada é gravado. Dado o bot conectado com um pedido aberto, quando o catálogo é registrado sem ele, então o pedido fica `cancelado` e ganha o mesmo aviso. Quando a gravação falha depois do cancelamento (o teste força um erro no meio da transação), então a rota responde 500, o bot continua conectado, o pedido continua `aberto` e não há aviso. Dado um envio que menciona o bot e uma desconexão disparados juntos, repetidos 20 vezes, então nunca sobra pedido aberto: ou o envio devolve o pedido e ele termina `cancelado` com aviso, ou o bot volta em `agentes_desconectados`, sem pedido.

**Teste previsto:** e2e da API, `test/desconexao.e2e-spec.ts`, "desconectar cancela os pedidos abertos e o bot avisa citando cada pedido", "o aviso soma não lidas sem menção nem notificação", "pedido já respondido e pedido vencido não ganham aviso", "desconectar de novo não grava nada", "o bot que sai do catálogo cancela e avisa do mesmo jeito", "a falha no meio desfaz a desconexão inteira" e "envio e desconexão juntos nunca deixam pedido aberto".

### CA3

**Marca:** teste HTTP

**Cenário:** Dado o cenário do CA2, com Ana, Bia, Caio e um membro de fora (Davi) ligados ao tempo real, e a conversa direta entre Bia e Caio. Quando o administrador desconecta o bot, então, depois do commit, cada pessoa recebe nesta ordem: `agente_atualizado` com `conectado: false` (os quatro), o `mensagem_criada` de cada aviso das conversas de que participa, com `autor.bot`, a citação e as contagens dela, e o `agente_respondendo` com `respondendo: false` e o `pedido_id` de cada pedido cancelado. Davi recebe o aviso do canal público, mas não o da conversa direta nem o falso dela. O pedido vencido publica só o `agente_respondendo` falso, sem mensagem. Desconectar sem pedido aberto publica só o `agente_atualizado`, e desconectar de novo não publica nada. Na saída do catálogo saem os mesmos três eventos, na mesma ordem.

**Teste previsto:** e2e da API, `test/desconexao.e2e-spec.ts`, "depois do commit saem agente_atualizado, os avisos e o respondendo falso, nessa ordem", "quem não participa não recebe o aviso nem o falso da conversa", "o vencido publica só o respondendo falso", "sem pedido aberto sai só o agente_atualizado" e "a saída do catálogo publica os mesmos eventos".

### CA4

**Marca:** teste HTTP

**Cenário:** Dado um pedido cancelado pela desconexão, quando o bot pede `POST /v1/bot/pedidos/:id/resposta` com `respondido` ou `falhou`, então recebe `pedido_encerrado` (409). O pedido continua `cancelado`, a conversa continua só com o aviso e nada é publicado. Dado o Serviço de agentes atendendo um pedido, quando a API do chat responde `pedido_encerrado` à gravação, tanto da resposta do modelo quanto do "não consegui atender", então o atendimento termina sem exceção. A gravação é chamada uma vez só, sem nova tentativa, e sai uma linha de log em info com o desfecho `descartado`, sem o texto do pedido nem o da resposta.

**Teste previsto:** e2e da API, `test/desconexao.e2e-spec.ts`, "resposta depois da desconexão é pedido_encerrado e não grava nada"; pytest, `tests/test_attendance.py`, "resposta e não consegui depois da desconexão são descartados sem nova tentativa".

### CA5

**Marca:** teste HTTP

**Cenário:** Dado um pedido aberto, quando a resposta do bot e a desconexão chegam juntas (as duas requisições em paralelo, repetidas 20 vezes, reconectando o bot e abrindo um pedido novo a cada rodada), então cada rodada grava um desfecho só. Ou a resposta recebe 201, o pedido fica `respondido` e não há aviso, ou a resposta recebe `pedido_encerrado`, o pedido fica `cancelado` e há um aviso só, sem a mensagem da resposta. Nunca há duas mensagens do bot para o mesmo pedido, e as duas requisições terminam sem 500 nem impasse do banco. O pytest do descarte é o do CA4.

**Teste previsto:** e2e da API, `test/desconexao.e2e-spec.ts`, "a disputa entre resposta e desconexão grava um desfecho só"; pytest, `tests/test_attendance.py`, o caso do CA4.

## Contrato

### PUT /v1/agentes/:id/conexao · alterada

A forma não muda: o mesmo corpo, a mesma resposta 200 e os mesmos erros. Muda o efeito de `{conectado: false}` quando o estado muda. Na mesma transação, a rota cancela os pedidos abertos do bot e grava os avisos, e depois do commit publica os eventos abaixo. A regra está no LLD, "Agentes e conexão". O snapshot OpenAPI não muda.

### PUT /v1/bot/catalogo · alterada

A forma não muda. O bot conectado que sai do catálogo é desconectado como na rota acima, dentro da transação do registro. O snapshot OpenAPI não muda.

### mensagem_criada · servidor → cliente · alterado

| Item | O que descreve |
| --- | --- |
| Quem recebe | Muda só a origem: o aviso de desconexão também o publica, depois do commit da desconexão, para os participantes da conversa do pedido (no canal público, todos os membros), sem o bot |
| Autenticação | A de sempre, pela sessão da conexão |
| Carga | A de sempre: a mensagem do aviso, com `autor.bot`, a `citacao` da mensagem do pedido e `mencoes` vazio, e as contagens de cada pessoa, com `nao_lidas` somado |
| Confirmação | Nenhuma |
| Erros | Nenhum. A falha de publicação vai para o log em warn e não desfaz a desconexão |

### agente_respondendo · servidor → cliente · alterado

| Item | O que descreve |
| --- | --- |
| Quem recebe | Muda só a origem: a desconexão publica o falso de cada pedido que cancelou ou expirou, pelo mesmo `AgentActivityPublisher.stopped` da F08-T05 |
| Autenticação | A da conexão |
| Carga | A da F08-T05, com `respondendo: false` |
| Confirmação | Nenhuma |
| Erros | Nenhum |

### agent_requests · chat · alterada

- Índice novo: `IDX_agent_requests_bot_open` em (`bot_id`, `created_at`) `WHERE state = 'aberto'`, para a desconexão achar os pedidos abertos do bot. O plano da F08-T03 o anunciou para esta fatia. Ele é declarado com `@Index` na entidade e criado na migração `1790000000013-AgentRequestsOpenByBot.ts`.
- Colunas, chaves e restrições: sem mudança. O estado `cancelado` já está no `agent_requests_state_check`.

### bot_actions · chat · sem mudança

O tipo `aviso_desconexao` já está no `bot_actions_type_check` desde a F08-T04, e esta tarefa só passa a gravá-lo.

## Verificação do contrato

- `PUT /v1/agentes/:id/conexao` com `false`: cancelamento, avisos, vencido sem aviso, repetição sem efeito e atomicidade: CA2. Os erros da rota não mudam e continuam provados pelo `test/agentes.e2e-spec.ts` da F08-T02.
- `PUT /v1/bot/catalogo` com o bot conectado que sai: CA2 e CA3.
- `mensagem_criada` do aviso, aos participantes, com as contagens, sem quem não participa: CA3.
- `agente_respondendo` falso na desconexão, inclusive do vencido: CA3.
- Ordem dos três eventos: CA3.
- `pedido_encerrado` (409) na resposta depois da desconexão: CA4. A disputa entre os dois: CA5.
- `UQ_bot_actions_request_type` com `aviso_desconexao`: um aviso por pedido em CA2 e CA5; a restrição já é provada pela F08-T04.
- `IDX_agent_requests_bot_open`: sem efeito observável; a migração é conferida no fim da tarefa (`pnpm migration:check`).

## Decisões

- **Nada fica em aberto.** As decisões abaixo, que a spec e o LLD não fixavam, foram tomadas com a opção recomendada (execução contínua).
- **Bloqueios #143 e #145 considerados resolvidos**, e a F08-T05 também. O plano parte do código das T02 e T04 e do que o plano da T05 descreve: `AgentActivityPublisher`, `StoppedRequest`, `CloseOutcome`, `ParticipationModule` e a migração `1790000000012`. A implementação começa depois de a T05 estar na branch.
- **Um aviso por pedido cancelado, e não um por conversa.** Cada aviso cita a mensagem do seu pedido (CA2: "citando o pedido"), e a unicidade de `bot_actions` é por pedido. Com dois pedidos na mesma conversa, cada um ganha o seu. O LLD foi atualizado.
- **O texto do aviso é montado na API do chat**, com o nome do bot: "O <nome> foi desconectado e não vai responder a este pedido.". A API grava o aviso (ADR 0026), e o Serviço de agentes nem sabe da desconexão. A frase sai do frame do CA1 pelo `get_design_context`, e o nome vem da linha do bot.
- **Pedido vencido na hora da desconexão** fica `expirado`, sem aviso, e publica só o falso. Ele já não estava aberto pela regra da validade, e a expiração gravada por qualquer consulta publica o falso (plano da F08-T05).
- **Ordem na transação.** Primeiro o `UPDATE people ... connected = false` condicional da T02, que trava a linha do bot e serializa com o `FOR SHARE` do envio (LLD, "Concorrência e idempotência"). Depois vêm a expiração e o cancelamento por `UPDATE ... WHERE bot_id = ANY($1) AND state = 'aberto' ... RETURNING`, com o nome e o @usuário do bot (`UPDATE ... FROM people`, como na T05). Por fim, os avisos, em ordem de conversa, `created_at` e id do pedido, cada um com a mensagem, a ação e `addMessageCounts`, que trava as linhas de contagem em ordem de pessoa. Disputa com a resposta do bot: as duas travam a linha do pedido e só a primeira sai de `aberto`. Disputa com o envio: a trava da linha do bot decide. O `SELECT ... FOR UPDATE` dos bots que saem do catálogo ganha `ORDER BY id`, para travar na mesma ordem do envio.
- **Momento do aviso**: `new Date()`, como a resposta do bot no `BotRepliesService`, para o aviso entrar depois da mensagem do pedido no histórico.
- **Módulos sem ciclo.** O aviso grava mensagem, contadores e `mensagem_criada` com as peças do `ConversationsModule`, e quem desconecta (a conexão e o catálogo) mora no `AgentsModule`, que o de conversas importa hoje. A saída é separar os pedidos num módulo mais baixo, o `AgentRequestsModule` (`src/agents/agent-requests.module.ts`), com o `AgentRequestsService`, o `AgentActivityPublisher`, o `BotGuard` e o `AgentRequestsController`. O `ConversationsModule` passa a importar só esse módulo, e o `AgentsModule` importa os dois. `forwardRef` fica de fora, pela regra do Nest de evitar dependência circular. Os arquivos não mudam de pasta.
- **`AgentDisconnectionService` no `ConversationsModule`** (`src/conversations/agent-disconnection.service.ts`), como o `BotRepliesService` da T04. `disconnectIn(manager, botIds)` grava tudo na transação de quem chama e devolve o que publicar. `publish(result)` publica depois do commit: primeiro os `mensagem_criada`, aviso por aviso, e depois o `stopped`. A transação continua no `AgentsService.setConnection` e no `CatalogService.register`, que passam o `EntityManager` (LLD, "Transações", atualizado).
- **Ordem dos eventos**: `agente_atualizado` (pelo `AgentAnnouncer`, como hoje), depois as mensagens, depois o falso, cada etapa esperando a anterior, que é a ordem do LLD. A tela já tira o agente da lateral e da lista de `@` antes de o aviso chegar, e o indicador some na mensagem do bot ou no falso (F08-T05).
- **O catálogo cancela todos os bots que saem**, e não só os que estavam conectados. Pela regra, um bot desconectado não tem pedido aberto, e a consulta por bot é barata com o índice novo.
- **O Serviço de agentes não muda.** O descarte do `pedido_encerrado` já existe desde a F08-T04 (`attendance.py`, desfecho `descartado` em info). A tarefa acrescenta só o pytest do caminho da desconexão, com a resposta e com o "não consegui". O atendimento não consulta a conexão antes de chamar o modelo. Um pedido despachado logo antes da desconexão ainda pode gastar uma chamada, e o 409 na gravação é a barreira (spec: "a API recusa tudo o que chega depois").
- **O `web` não muda.** O aviso é uma mensagem de bot comum (`autor.bot`, citação, `AgentText`), que a lista já desenha desde a T04. O indicador e a lista de `@` já reagem ao `mensagem_criada`, ao falso e ao `agente_atualizado` (T02, T03 e T05). O frame do CA1 parte de "Mensagem do Agente" e não cria estilo novo. A chegada do aviso é anunciada como "Assistente respondeu.", como qualquer mensagem do bot (T05), e o texto do aviso fica na lista para o leitor de tela.
- **Atomicidade provada por falha forçada**: o e2e usa `vi.spyOn` no `AgentRequestsService` para chamar o cancelamento e lançar logo depois. Assim prova que o bot, o pedido e o aviso voltam juntos, sem tocar no banco.
- **Testes de navegador ficam para a fatia 7** ("desconectar durante o pedido"), como a spec divide.

## Arquivos e interfaces

**`chat-api`**

- `src/agents/agent-requests.module.ts` (novo): `AgentRequestsModule`, com `TypeOrmModule.forFeature([AgentRequestEntity, BotActionEntity])`, `ParticipationModule` e `RealtimeModule`. Registra o `AgentRequestsController`, provê e exporta `AgentRequestsService`, `AgentActivityPublisher` e `BotGuard`.
- `src/agents/agents.module.ts`: importa `AgentRequestsModule` e `ConversationsModule` e deixa de prover o que foi para o módulo novo. Fica com `CatalogService`, `AgentsService`, `AgentAnnouncer`, o `CatalogController` e o `AgentsController`.
- `src/conversations/conversations.module.ts`: importa `AgentRequestsModule` no lugar de `AgentsModule`, provê `AgentDisconnectionService` e o exporta.
- `src/agents/agent-requests.service.ts`: `CancelledRequest = StoppedRequest & { messageId: string; conversationType: ConversationEntity['type'] }`, e `endOpenOfBotsIn(manager, botIds: string[]): Promise<{ cancelled: CancelledRequest[]; expired: StoppedRequest[] }>`, que grava a expiração e depois o cancelamento, em ordem de conversa, `created_at` e id.
- `src/conversations/agent-disconnection.service.ts` (novo): `disconnectionNotice(nome: string): string`; `DisconnectionResult { notices: { conversation; messageId; recipients; counts }[]; stopped: StoppedRequest[] }`; `AgentDisconnectionService.disconnectIn(manager, botIds): Promise<DisconnectionResult>`, que insere a mensagem, a ação `aviso_desconexao` e as contagens de cada pedido cancelado; e `publish(result): Promise<void>`, com `messageById` e `ConversationEvents.messageCreated` por aviso e depois `AgentActivityPublisher.stopped`, falhas em warn.
- `src/agents/agents.service.ts`: `setConnection` com `false` roda numa transação o `UPDATE` condicional e o `disconnection.disconnectIn`. Depois do commit chama `announcer.announce` e `disconnection.publish`. Conectar não muda.
- `src/agents/catalog.service.ts`: `register(entries): Promise<{ disconnected: AgentRef[]; notices: DisconnectionResult }>`. `syncBots` chama `disconnectIn(manager, droppedIds)` na transação do registro, e o `FOR UPDATE` ganha `ORDER BY id`.
- `src/agents/catalog.controller.ts`: depois do commit, `announcer.announce(disconnected)` e então `disconnection.publish(notices)`.
- `src/database/entities/agent-request.entity.ts`: `@Index('IDX_agent_requests_bot_open', ['botId', 'createdAt'], { where: "state = 'aberto'" })`.
- `migrations/1790000000013-AgentRequestsOpenByBot.ts` (nova): o índice parcial; registrada em `src/database/data-source.ts`.
- `test/support/test-app.ts`: helper para desconectar o bot pela rota e ler os avisos de um pedido, se os da T02 e da T04 não servirem.
- `test/desconexao.e2e-spec.ts` (novo): os casos dos CA2 a CA5.

**`agents`**

- `tests/test_attendance.py`: o caso do CA4 (respx com 409 `pedido_encerrado` na rota de resposta, parametrizado com o modelo que responde e com o que falha). Nenhum arquivo de `src/` muda.

**`web`** e **`packages/chat-events`**: nenhum arquivo muda.

## Testes existentes que mudam

- `apps/chat-api/test/agentes.e2e-spec.ts`, `agentes-tempo-real.e2e-spec.ts` e `bots.e2e-spec.ts`: sem mudança de comportamento. Desconectar e sair do catálogo sem pedido aberto continuam como antes, e só o retorno interno do `CatalogService.register` muda.
- `apps/chat-api/test/respostas-do-bot.e2e-spec.ts` e `agente-respondendo.e2e-spec.ts`: sem mudança. Os serviços continuam acessíveis por `app.get`, agora vindos do `AgentRequestsModule`.
- `apps/chat-api/test/openapi.e2e-spec.ts`: sem mudança, e o snapshot também não muda.

## Mudança de dados

Nenhuma. O índice é criado sobre os dados que existem, e nenhum pedido aberto antigo é tocado na migração.

## Documentos atualizados

- `docs/lld.md`, seção "Agentes e conexão", item "Desconectar": detalhe planejado com a ordem da transação, um aviso por pedido cancelado e o texto, o vencido gravado expirado sem aviso, a disputa com a resposta, o catálogo na transação do registro e a ordem dos eventos.
- `docs/lld.md`, seção "Interfaces", linhas de `PUT /v1/agentes/:id/conexao` e `PUT /v1/bot/catalogo`: desconectar, ou sair do catálogo, cancela e avisa na mesma transação.
- `docs/lld.md`, seção "Transações": detalhe planejado sobre onde a transação começa nos pedidos aos agentes e como o `EntityManager` passa às peças de outros módulos. A questão geral continua em "Questões em aberto".
- `docs/hld.md`: nenhuma mudança (a seção 6.3 e a 7 já descrevem a desconexão).
