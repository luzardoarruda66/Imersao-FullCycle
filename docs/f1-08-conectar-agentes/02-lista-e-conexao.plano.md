# Plano da F08-T02: Lista e conexão

Tarefa: [issue #143](https://github.com/luzardoarruda66/Imersao-FullCycle/issues/143) · Spec: [spec.md](spec.md) · PRD: [prd.md](prd.md)

## Critérios

### CA1

**Marca:** revisão humana

**Cenário:** Quem revisa abre no Figma (`GXeHfkmxrSH9mGMHTweQSP`, página Telas) os frames de agentes da spec, "Decisões de implementação", "Design", nos temas claro e escuro: a lateral (`25:21570`, `25:22334`, `25:23098`, `25:23870`, `174:45363`, `174:45644`, `174:45923`, `174:46204`), o diálogo "Agentes" (`26:30181`, `26:30973`, `26:31758`, `26:32554`, `26:33348`, `26:34140`, `26:34930`, `26:35730`, `177:46263`, `177:46341`, `177:46302`, `177:46380`, `151:43444`) e o "Desconectar agente" (`26:36510`, `26:37294`, `179:47375`, `179:47412`). Precisa encontrar, em todo frame que descreve o Assistente, a descrição do catálogo ("Assistente de IA do workspace. Por enquanto, apresenta-se e diz o que faz; resumos, tarefas e dados de vendas chegam nas próximas versões."), sem as capacidades das F1-09 a F1-11, e, nos três frames de "Desconectar Assistente?" (`26:36510`, `26:37294` e os de erro `179:47375`/`179:47412`), a frase "Os pedidos que ele estiver atendendo param na hora.". A mudança é feita no Figma antes do primeiro commit de código da tarefa, e o PR cita os nodes alterados.

### CA2

**Marca:** teste HTTP

**Cenário:** Dado o `@assistente` registrado pelo catálogo, um agente fora do catálogo, um administrador com cargo e um membro que não administra, quando cada um pede `GET /v1/agentes`, então os dois recebem a mesma lista: os agentes do catálogo (id da linha do bot, nome, @usuário, descrição e `conectado`), sem o fora do catálogo, e `administradores` (id, nome, @usuário, cargo e presença), sem o bot e sem quem não administra; sem sessão, `sessao_invalida` (401); sem administrador no workspace, `administradores` vem vazio. Quando o administrador pede `PUT /v1/agentes/:id/conexao` com `{conectado: true}` e depois `false`, então recebe 200 com o agente no estado novo, e o `GET` seguinte o mostra; com o mesmo estado de novo, 200 sem mudança. Quando o membro que não administra pede o mesmo, recebe `somente_administrador` (403), inclusive para um id que não existe, e nada muda. Quando um administrador perde o papel (`contas tirar-admin`) com a sessão aberta, o `PUT` seguinte dele recebe `somente_administrador`. Quando o administrador pede com um id que não existe, que não é UUID, de um membro ou do agente fora do catálogo, recebe `agente_inexistente` (404); com corpo fora do schema, `dados_invalidos` (400).

**Teste previsto:** e2e da API, `test/agentes.e2e-spec.ts`, "lista os agentes do catálogo e os administradores, para todo membro", "lista sem administrador", "administrador conecta e desconecta", "o mesmo estado de novo responde 200 sem mudar", "quem não administra recebe somente_administrador", "papel retirado com a lista aberta é recusado", "agente inexistente, fora do catálogo ou id inválido" e "corpo inválido".

### CA3

**Marca:** teste HTTP

**Cenário:** Dado três membros conectados ao tempo real, um deles administrador, quando o administrador conecta o `@assistente`, então os três recebem `agente_atualizado` com id, nome, @usuário e `conectado: true`, e o bot não recebe nada; quando conecta de novo, nenhum evento sai. Dado um membro desconectado do tempo real durante a conexão, quando ele reconecta com o último evento confirmado, então recebe o `agente_atualizado` na reposição. Dado o `@assistente` conectado, quando o catálogo é registrado sem ele, então sai `agente_atualizado` com `conectado: false`; registrar de novo sem ele não publica. Dado 15 membros conectados e 10 agentes no catálogo, quando o administrador alterna a conexão a 10 pedidos por segundo por 10 s, então o p95 entre a resposta da rota e a chegada do evento a cada membro fica ≤ 1 s.

**Teste previsto:** e2e da API, `test/agentes-tempo-real.e2e-spec.ts`, "conectar publica agente_atualizado para todos os membros", "o mesmo estado não publica", "quem estava fora recebe na reposição" e "agente conectado que sai do catálogo publica a desconexão"; `test/desempenho-agentes.e2e-spec.ts`, "entrega agente_atualizado aos 15 membros com p95 ≤ 1 s"; unidade, `packages/chat-events/src/index.spec.ts`, "agente_atualizado é guardado para a reposição e valida a carga".

### CA4

**Marca:** teste de unidade

**Cenário:** Dado a lista de agentes no SWR, quando a lateral é desenhada para o administrador sem nenhum conectado, com parte conectada, com todos conectados e para quem não administra, então a seção "Agentes" mostra os conectados e a ação `connect` ("Conectar agentes"), `add` ("Adicionar agente"), `manage` e `view` ("Ver agentes"), com os textos dos frames; sem a lista, mostra só a ação, como em "Lista indisponível". Quando a ação é acionada, por clique ou teclado, abre o diálogo "Agentes", que desenha Carregando, Erro, Vazio, Admin sem conectados, Admin com conectado, Membro sem conectados, Membro com conectado (com os administradores, link para o Perfil e "Enviar mensagem") e Membro sem administradores. Quando o administrador conecta, o botão fica em Conectando e, no sucesso, o agente passa a conectado; no erro, aparece o texto de "Erro ao conectar"; com `somente_administrador`, o de "Sem papel ao conectar", e a lista é relida. Quando ele escolhe Desconectar, abre o `ConfirmDialog` "Desconectar Assistente?", com Padrão, Enviando e Erro ao desconectar. Quando chega `agente_atualizado`, a lateral e o diálogo mudam sem nova requisição. A Server Action valida a entrada, repassa à API e traduz `somente_administrador`, `agente_inexistente`, sessão inválida e API fora; `GET /api/agentes` repassa a lista só com os campos da tela.

**Teste previsto:** Vitest, `src/app/components/agent/sidebar-agents.test.tsx`, "os quatro estados da ação e a lista indisponível"; `src/app/components/agent/agents-dialog.test.tsx`, "estados do administrador", "estados de quem não administra", "conectar, erro e sem papel" e "desconectar com confirmação"; `src/lib/agents.test.ts`, "estado da ação da lateral" e "aplica agente_atualizado"; `src/app/actions/agents.test.ts`, "conecta, desconecta e traduz os erros"; `src/app/api/agentes/route.test.ts`, "repassa a lista e trata sessão e API fora".

### CA5

**Marca:** revisão humana

**Cenário:** Quem revisa confere que o PR traz os e2e da `chat-api` do CA2 e do CA3 (inclusive "papel retirado com a lista aberta" e o de desempenho), os Vitest do `web` do CA4, o `apps/chat-api/openapi.json` regravado com as duas rotas, os dois códigos novos e o esquema de resposta, e que as conferências `chat-events`, `chat-api` e `web` da CI estão verdes (o teste de snapshot roda na `chat-api`).

## Contrato

### GET /v1/agentes · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Sessão (cookie `sid`), qualquer membro |
| Parâmetros de caminho e de consulta | Nenhum |
| Corpo da requisição | Nenhum |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 200 `{ agentes: Agente[], administradores: Administrador[] }`. `Agente`: `id` (UUID da linha do bot), `nome`, `usuario`, `descricao`, `conectado` (boolean); sem os fora do catálogo; ordem por nome. `Administrador`: `id`, `nome`, `usuario`, `cargo` (string ou nulo), `presenca` (`online` ou `ausente`); só membros com o papel; ordem por nome |
| Cabeçalhos de resposta | Nenhum |
| Erros | 401 `sessao_invalida` |

### PUT /v1/agentes/:id/conexao · nova

| Item | O que descreve |
| --- | --- |
| Autenticação | Sessão; só administrador, conferido pelo membro que a sessão carrega a cada requisição |
| Parâmetros de caminho e de consulta | `id`: string, obrigatório; o UUID da linha do bot. Fora do formato é `agente_inexistente`, e não `dados_invalidos` |
| Corpo da requisição | `{ conectado: boolean }`, obrigatório, sem outros campos |
| Cabeçalhos de entrada | Só o de autenticação |
| Resposta de sucesso | 200, o `Agente` como no `GET /v1/agentes`, no estado depois do pedido (também quando já estava nele) |
| Cabeçalhos de resposta | Nenhum |
| Erros | 400 `dados_invalidos` (corpo fora do schema); 401 `sessao_invalida`; 403 `somente_administrador` (conferido antes do agente); 404 `agente_inexistente` (id que não existe, não é UUID, é de um membro ou de um bot fora do catálogo) |

### agente_atualizado · servidor → cliente · novo

| Item | O que descreve |
| --- | --- |
| Quem recebe | Todos os membros (`type = 'membro'`), um evento por pessoa, depois do commit da conexão, da desconexão ou da desconexão de um bot conectado que sai do catálogo. Guardado nos eventos de reconexão (não é só ao vivo) |
| Autenticação | A da conexão (handshake pelo cookie) |
| Carga | `{ id: string, nome: string, usuario: string, conectado: boolean }`, todos obrigatórios; `id` é o da linha do bot |
| Confirmação | Nenhuma |
| Erros | Nenhum |

### Códigos de erro · alterado

`ERROR_CODES` ganha `somente_administrador` e `agente_inexistente`.

## Verificação do contrato

- `GET /v1/agentes` 200, com a ordem, o fora do catálogo excluído e os administradores com cargo e presença: CA2.
- `GET /v1/agentes` 401 `sessao_invalida`: CA2.
- `PUT /v1/agentes/:id/conexao` 200 (conectar, desconectar e o mesmo estado): CA2.
- `PUT /v1/agentes/:id/conexao` 400 `dados_invalidos`: CA2.
- `PUT /v1/agentes/:id/conexao` 401 `sessao_invalida`: sem caso próprio; o guard de sessão é global e já provado em toda rota com sessão (`test/entrar.e2e-spec.ts`), e a rota não é `@Public()`, o que o snapshot OpenAPI mostra.
- `PUT /v1/agentes/:id/conexao` 403 `somente_administrador`, inclusive com o papel retirado: CA2.
- `PUT /v1/agentes/:id/conexao` 404 `agente_inexistente`: CA2.
- `agente_atualizado` para todos os membros, nunca para o bot, sem repetição no mesmo estado, na reposição, na saída do catálogo e com p95 ≤ 1 s: CA3.
- Schema de `agente_atualizado` no `chat-events`: CA3.
- `GET /api/agentes` e a Server Action: CA4.

## Decisões

- **Nada fica em aberto.** As decisões abaixo que a spec não fixava foram tomadas com a opção recomendada, a pedido do usuário (execução contínua).
- **Bloqueio pela #142 considerado resolvido**: a F08-T01 está sendo implementada agora conforme o plano aprovado (`01-bot-e-catalogo.plano.md`), e este plano parte do código descrito nele (módulo `src/agents/`, colunas de bot em `people`, `CatalogService`). A implementação desta tarefa começa depois de a T01 estar na `main`.
- **O id do agente nas rotas e no evento é o UUID da linha do bot**, e não o id do catálogo: é o mesmo id do `autor` e das `mencoes` (fatia 3), e a lista de `@` e a lateral casam o evento pelo mesmo id. O id do catálogo fica só entre a API do chat e o Serviço de agentes.
- **`PUT` responde 200 com o agente**, inclusive quando o estado já era aquele: a tela atualiza com o que voltou, sem esperar o evento, e repetir é sucesso, como pede o LLD.
- **Papel conferido antes do agente**: quem não administra recebe 403 para qualquer id, sem descobrir quais existem. O papel vem do `Member` que o `SessionAuth.validate` relê do banco a cada requisição, então o papel retirado pela operação vale na hora, sem tocar na sessão.
- **Id fora do formato UUID é `agente_inexistente` (404)**, e não `dados_invalidos`, como o `pessoa_inexistente` do Perfil: a conferência fica no serviço, e não num pipe do parâmetro.
- **"Repetir não publica" sem corrida**: a mudança é um `UPDATE people SET connected = $1, updated_at = now() WHERE id = $2 AND type = 'bot' AND NOT out_of_catalog AND connected <> $1 RETURNING ...`. Só a linha que mudou publica; sem linha, uma leitura decide entre o 200 do mesmo estado e o 404. Dois pedidos simultâneos iguais publicam uma vez, e um registro do catálogo concorrente que marca o bot fora do catálogo faz o `UPDATE` não casar (o Postgres reavalia o `WHERE` depois da trava da linha).
- **Desconectar nesta fatia só muda o estado e publica**: cancelar os pedidos abertos e gravar os avisos entra na fatia 6, na mesma transação, como diz a spec. Ainda não há pedidos (fatia 3).
- **Saída do catálogo publica a desconexão**: o `CatalogService.register` da T01 passa a devolver os bots conectados que marcou fora do catálogo, e o controller do catálogo os anuncia depois do commit, como o plano da T01 deixou para esta fatia.
- **Publicação num serviço só, `AgentAnnouncer`**, usado pela conexão e pelo catálogo: busca os membros (`type = 'membro'`) e publica por pessoa com `EventPublisher.publish`, com `Promise.allSettled` e `warn` na falha, como o `ProfileService.announce`. Uma falha de publicação não derruba a resposta: o estado já está gravado, e a próxima leitura o traz.
- **`administradores` ganha a presença** (além de id, nome, @usuário e cargo): os frames do diálogo mostram a bolinha no avatar, e a lateral já tem o armazenamento de presença que o `presenca_alterada` atualiza. O LLD foi atualizado.
- **Ordem por nome** nas duas listas, como a lista de `@` e a busca de pessoas.
- **Casca lê a lista no servidor**: o `Shell` lê `GET /v1/agentes` junto da lista de conversas (`Promise.all`) e a passa à lateral, que a entrega ao SWR (chave `agentes`) como `fallbackData`, como faz com as conversas; o diálogo revalida pelo `GET /api/agentes` ao abrir. Sem isso, a seção piscaria vazia a cada carga. Falha da leitura não derruba a casca: a seção mostra o estado "Lista indisponível".
- **O papel na tela vem de `administradores`** (o id de quem pede está na lista), e não do `administrador` do membro da sessão: muda junto com a lista quando ela é relida, e a recusa `somente_administrador` relê a lista, o que tira os botões. O `Shell` passa à lateral o id do membro da sessão.
- **`agente_atualizado` é aplicado no SWR pela lateral**, que fica montada na casca inteira: troca `conectado` do agente na lista; um id que a lista não tem dispara uma releitura (catálogo mudou). A fatia 3 lê a mesma chave para a lista de `@` e para o aviso do H6.
- **Uma Server Action só, `setAgentConnectionAction(agentId, conectado)`**, chamada pelo botão Conectar e pela confirmação do Desconectar (ADR 0024). Devolve `{status: "ok", agente}` ou `{status: "error", code, message}`; sessão inválida apaga o cookie e manda para "Entrar", como as outras. Sem `revalidatePath`: a lateral vive no SWR, e a resposta mais o evento bastam.
- **Componentes novos em `components/agent/`** (design system, "Organização no código"): `AgentAvatar`, `AgentRow`, `SidebarAgents` (a seção, com o `SidebarAction`), `AgentsDialog` e o `ConfirmDialog` existente para o "Desconectar agente". Os textos, os ícones e as classes saem do `get_design_context` dos frames do CA1, pelo fluxo "Do Figma para o código"; a validação visual nos dois temas entra na definição de pronto, e não num critério.
- **Os administradores no diálogo** usam o `PresenceAvatar`, o link para `/pessoas/[id]` e o `OpenDirectButton` (Server Action `openDirectAction` que já existe), sem a própria pessoa quando ela é administradora (a visão de administrador não mostra a seção).
- **Testes de navegador ficam para a fatia 7**, como a spec divide ("Decisões de teste", item 4); o CA5 pede só e2e da `chat-api` e Vitest.

## Arquivos e interfaces

**`chat-events`** (pode começar primeiro: os outros dois dependem dele)

- `packages/chat-events/src/index.ts`: `agente_atualizado: z.object({ id, nome, usuario, conectado: z.boolean() })` em `eventDataSchemas`, `chatEventSchema` e `chatEventDraftSchema`; `isLiveOnly` não muda (o evento é guardado).
- `packages/chat-events/src/index.spec.ts`: o caso do CA3.

**`chat-api`**

- `src/errors/app-error.ts`: `somente_administrador` e `agente_inexistente` em `ERROR_CODES`.
- `src/agents/agents.schemas.ts`: `connectionSchema` (`z.object({ conectado: z.boolean() }).strict()`) e `ConnectionDto`.
- `src/agents/agent-announcer.service.ts`: `AgentAnnouncer.announce(agents: { id, nome, usuario, conectado }[]): Promise<void>`, que publica `agente_atualizado` para cada membro.
- `src/agents/agents.service.ts`: `AgentsService.list(): Promise<{ agentes: Agent[]; administradores: Admin[] }>` (presença pelo `PresenceService`) e `AgentsService.setConnection(member: Member, id: string, conectado: boolean): Promise<Agent>`, com o `UPDATE` condicional e o anúncio depois dele; tipos `Agent` e `Admin`.
- `src/agents/agents.controller.ts`: `@Controller('agentes')`, `@ApiTags('agentes')`; `@Get() list()`; `@Put(':id/conexao') setConnection(@Param('id') id, @Body({ schema: connectionSchema }) body, @CurrentUser() member: Member)`.
- `src/agents/catalog.service.ts` (da T01): `register` passa a devolver os bots conectados que saíram do catálogo (`Promise<AgentRef[]>`). `src/agents/catalog.controller.ts`: chama `AgentAnnouncer.announce` com eles, depois do commit.
- `src/agents/agents.module.ts`: importa `RealtimeModule` e `PresenceModule`; registra `AgentsController`, `AgentsService` e `AgentAnnouncer`.
- `src/openapi/document.ts`: esquemas `Agente` e `Administrador`; `set('/v1/agentes', 'get', {200, 401})` e `set('/v1/agentes/{id}/conexao', 'put', {200, 400, 401, 403, 404}, corpo)`.
- `openapi.json`: regravado com `pnpm openapi`.
- `test/support/test-app.ts`: helper `makeAdmin(personId)` (ou uso direto do repositório, como em `pessoas.e2e-spec.ts`), além do `registerCatalog` da T01.
- `test/agentes.e2e-spec.ts`, `test/agentes-tempo-real.e2e-spec.ts`, `test/desempenho-agentes.e2e-spec.ts`: os casos do CA2 e do CA3.

**`web`**

- `src/lib/agents.ts`: tipos `Agent`, `AgentAdmin`, `AgentList` e `SidebarAgentsAction = "connect" | "add" | "manage" | "view"`; `sidebarAction(list, memberId)`, `isAdmin(list, memberId)`, `applyAgentUpdate(list, dados)` (devolve a lista nova, ou `null` quando o agente não está nela) e `AGENTS_KEY = "agentes"`. `src/lib/agents.test.ts`.
- `src/server/agents.ts` (`server-only`): `getAgents(): Promise<ApiResult<AgentList>>` e `setAgentConnection(id, conectado): Promise<ApiResult<Agent>>`.
- `src/app/api/agentes/route.ts`: `GET`, que repassa só os campos da tela; 401 apaga o cookie; 503 com a API fora. `route.test.ts`.
- `src/app/actions/agents.ts`: `setAgentConnectionAction(agentId: string, conectado: boolean): Promise<SetAgentConnectionResult>`, com o schema Zod da entrada e as mensagens dos frames. `agents.test.ts`.
- `src/app/components/agent/agent-avatar.tsx`: `AgentAvatar` (`Bot` do Lucide), com os tamanhos do Avatar.
- `src/app/components/agent/agent-row.tsx`: `AgentRow` (avatar, nome, @, descrição e a ação ou o estado), com o botão Conectar ou Desconectar só para o administrador.
- `src/app/components/agent/sidebar-agents.tsx`: `SidebarAgents({ initial, memberId })`, a seção "Agentes" com os conectados e o `SidebarAction`; o hook `useAgentList(initial)` (SWR com `fallbackData` e a inscrição em `agente_atualizado`). `sidebar-agents.test.tsx`.
- `src/app/components/agent/agents-dialog.tsx`: `AgentsDialog({ open, onOpenChange, memberId })`, nos estados do CA4, com o `ConfirmDialog` do "Desconectar agente". `agents-dialog.test.tsx`.
- `src/app/components/workspace-nav/sidebar.tsx`: `Sidebar` ganha `agents: AgentList | null` e `memberId: string` e desenha `SidebarAgents` depois de "Conversas diretas".
- `src/app/(logada)/layout.tsx`: o `Shell` lê `getConversationList()` e `getAgents()` em paralelo e passa `agents` e `session.member.id` à lateral; a sessão inválida na leitura dos agentes segue o mesmo redirecionamento da lista.

## Testes existentes que mudam

- `apps/chat-api/test/openapi.e2e-spec.ts`: a lista de caminhos ganha `/v1/agentes` e `/v1/agentes/{id}/conexao`, porque as rotas são novas.
- `apps/chat-api/test/bots.e2e-spec.ts` (da T01): o caso "agente fora do catálogo e de volta" continua; a publicação na saída do catálogo ganha caso próprio no `agentes-tempo-real.e2e-spec.ts`.
- `apps/web/src/app/components/workspace-nav/sidebar.test.tsx`: a `Sidebar` recebe `agents` e `memberId`, e os casos passam a montá-la com uma lista de agentes (ou `null`), porque a seção nova faz parte dela.

## Mudança de dados

Nenhuma. O estado `connected` e as colunas de bot vêm da migração da T01; numa instalação nova, nenhum agente nasce conectado.

## Documentos atualizados

- `docs/lld.md`, seção "Interfaces", linha `GET /v1/agentes`: presença nos administradores, ordem por nome e o id do agente como o da linha do bot.
- `docs/lld.md`, seção "Interfaces", linha `PUT /v1/agentes/:id/conexao`: resposta 200 com o agente, o papel conferido a cada requisição e antes do agente, e o id fora do formato como `agente_inexistente`.
- `docs/lld.md`, seção "Interfaces", linha do evento `agente_atualizado`: sai também na desconexão do bot que sai do catálogo.
- `docs/lld.md`, seção "Cliente", "Agentes no cliente": a casca lê a lista no servidor e a entrega ao SWR, o estado "Lista indisponível", e o papel na tela vindo de `administradores`.
