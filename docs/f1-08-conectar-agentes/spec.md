# Spec: F1-08 Conectar agentes

Plano de implementação da F1-08 do roadmap (`docs/roadmap.md`, Fase 1), que entrega junto o FD-04
(Serviço de agentes), como a F1-01 entregou o FD-02. O quê e para quem está no [PRD](prd.md); a
arquitetura, no HLD (`docs/hld.md`), seção 6.3, e nos ADRs
[0026](../adr/0026-conexao-do-agente-no-banco-do-chat.md) e
[0027](../adr/0027-api-do-chat-reconhece-o-pedido.md); as regras e os mecanismos, no LLD
(`docs/lld.md`), seções "Integrações externas", "Segurança", "Concorrência e idempotência",
"Erros", "Dados", "Interfaces", "Agentes e conexão", "Pedido ao agente", "Limite de pedidos e teto
de custo", "Processos de segundo plano", "Cliente", "Valores e configuração" e "Ambiente de
desenvolvimento". As decisões tomadas na entrevista que levou a esta spec estão no fim, em
"Registro das decisões".

## Problema

Os agentes ainda não existem para o membro: ninguém consegue pôr um agente no workspace, saber
quais existem nem mencioná-lo e receber resposta. No código, a API do chat não conhece bots nem
pedidos, não tem credencial além da sessão, e o Serviço de agentes só tem a conferência de saúde.

## Solução

O Serviço de agentes registra o catálogo (hoje, o `@assistente`) na API do chat a cada subida, e
cada agente vira uma linha de bot na tabela das pessoas, com o estado de conexão. O administrador
conecta e desconecta pela API do chat, que publica a mudança a todos. Ao gravar uma mensagem que
menciona um bot conectado, a API do chat cria o pedido na mesma transação e o devolve ao BFF, que o
dispara no Serviço de agentes. O agente roda pelo `LiteLlm` do ADK, numa chamada só ao modelo, e
grava a resposta como bot, citando o pedido. Desconectar fecha os pedidos abertos na mesma
transação, e a API recusa tudo o que chega depois.

## Histórias de usuário

**Conexão**

1. Como administrador, quero ver todos os agentes do catálogo, com nome, @, descrição e estado,
   para escolher quais ligar.
2. Como administrador, quero conectar um agente sem configurar nada, para que ele valha em todas as
   conversas.
3. Como administrador, quero desconectar um agente, depois de confirmar, para parar o que ele faz.
4. Como membro, quero ver o agente aparecer e sumir da lateral e da sugestão de menção em até 1 s,
   sem recarregar, e na reconexão se eu estava fora.
5. Como membro que não administra, quero ver a mesma lista, sem botões, com os administradores a
   quem pedir, cada um com link para o Perfil e a conversa direta.
6. Como membro que não administra, quero que a API recuse conectar e desconectar, mesmo que eu
   tenha perdido o papel com a lista aberta.
7. Como membro de um workspace sem administrador, quero saber que isso é com a operação.

**Pedido**

8. Como membro, quero ver os agentes conectados na sugestão de menção, com o avatar e a marca
   "Agente", em qualquer conversa, inclusive canal privado e conversa direta.
9. Como membro, quero que mencionar um agente conectado gere um pedido e que a resposta chegue na
   mesma conversa, como bot, para todos os participantes.
10. Como participante, quero ver "Assistente está digitando…" enquanto o agente atende, inclusive
    se eu abrir a conversa ou reconectar no meio do atendimento.
11. Como membro, quero a resposta em até 5 s (p95), com custo de até US$ 0,01 por pedido.
12. Como membro, quero que editar o pedido não gere nova resposta e que apagá-lo não apague a
    resposta.
13. Como membro, quero citar e copiar a mensagem do agente, e que ninguém a edite nem apague.
14. Como membro, quero que dois agentes mencionados na mesma mensagem gerem um pedido cada.

**Falhas**

15. Como membro, quero que o agente diga na conversa que não conseguiu atender quando o modelo
    falha, demora ou passaria do teto de custo, sem resposta inventada.
16. Como quem pediu, quero ver, só para mim e ao lado da mensagem, que o agente não recebeu o
    pedido.
17. Como quem pediu, quero ver, só para mim, que fiz muitos pedidos em pouco tempo e posso tentar
    de novo em um minuto, sem o pedido ser atendido.
18. Como quem pediu, quero ver, só para mim, que o agente que mencionei à mão não está conectado e
    a quem pedir, com a mensagem enviada como texto comum.
19. Como participante, quero que a conversa mostre que o agente foi desconectado e não vai
    responder quando isso acontece no meio de um pedido, e que nenhuma resposta chegue depois.
20. Como membro, quero que mensagens antigas que mencionam um agente hoje desconectado não gerem
    pedido nem aviso.

**Acessibilidade**

21. Como membro, quero abrir a lista, conectar, desconectar, confirmar e escolher o agente na
    sugestão por teclado, com 100 de Acessibilidade no Lighthouse nos dois temas.
22. Como membro com leitor de tela, quero ouvir que o agente está respondendo e a chegada da
    resposta.

**Quem desenvolve e opera**

23. Como pessoa que desenvolve, quero acrescentar um agente só no Serviço de agentes, sem mexer no
    código do chat nem no BFF.
24. Como pessoa que opera, quero que a operação não consiga criar um membro com o @ de um agente.
25. Como pessoa que desenvolve, quero que a CI e os testes de navegador façam o agente responder sem
    chamar o modelo real, e que o modelo falso nunca suba fora do ambiente de teste.
26. Como pessoa que opera, quero trocar de provedor de modelo mudando só o valor de duas
    variáveis.
27. Como pessoa que opera, quero ler nos logs o tempo de resposta, o custo e o desfecho de cada
    pedido, sem o texto das mensagens.

## Decisões de implementação

**Design.** O Figma do projeto é o `GXeHfkmxrSH9mGMHTweQSP` (`docs/design-system.md`). Os frames da
F1-08 ficam na página Telas e são o que o código implementa pelo fluxo "Do Figma para o código" do
design system:

| Onde | Frames |
| --- | --- |
| Lateral (seção "Casca") | `Casca / Agentes /` Admin sem nenhum conectado (`25:21570`), Admin com parte conectada (`25:22334`), Admin com todos conectados (`25:23098`), Quem não administra (`25:23870`); Lista indisponível, quem não administra e admin, claro e escuro (`174:45363`, `174:45644`, `174:45923`, `174:46204`) |
| Diálogo "Agentes" (seção "Diálogos da casca") | `Diálogos / Agentes /` Carregando (`26:30181`), Erro (`26:30973`), Vazio (`26:31758`), Admin sem conectados (`26:32554`), Admin com conectado (`26:33348`), Membro sem conectados (`26:34140`), Membro com conectado (`26:34930`), Conectando (`26:35730`), Erro ao conectar (`177:46263`, `177:46341`), Sem papel ao conectar (`177:46302`, `177:46380`); Membro sem administradores (`151:43444`) |
| Diálogo "Desconectar agente" | Padrão (`26:36510`), Enviando (`26:37294`), Erro ao desconectar (`179:47375`, `179:47412`) |
| Conversa (seção "Conversa") | Lista de menções com Agente (`182:47931`, `182:48226`); Menção a Agente (`182:48514`, `182:48900`); Mensagem do Agente (`184:49825`, `184:50450`); Agente digitando (`192:51184`, `192:51497`); Agente não conseguiu (`196:51720`, `196:52073`); Erro do agente: não recebeu (`157:45398`, `196:52426`); Erro do agente: limite de pedidos (`157:44855`, `196:52483`) |

Ajustes no Figma, feitos pela fatia indicada antes do código dela, nos temas claro e escuro:

- **Descrição do agente** (fatia 2): o Figma descreve o Assistente com capacidades das F1-09 a
  F1-11. Os frames de agentes passam a usar a descrição do catálogo (abaixo); cada funcionalidade
  seguinte atualiza a descrição no código e no Figma quando entregar a capacidade.
- **"Desconectar Assistente?"** (fatia 2): o texto ganha "Os pedidos que ele estiver atendendo
  param na hora." nos três frames do diálogo, como exige o H2 do PRD.
- **Frame novo, agente desconectado** (fatia 3): o aviso do H6, no padrão inline dos erros do
  agente, só para quem enviou: "O Assistente não está conectado. Peça a Luiz Carlos ou Ana Souza."
  Os nomes vêm dos administradores; sem administrador, o texto fala na operação, como no frame
  "Membro sem administradores".
- **Frame novo, desconectado no meio do pedido** (fatia 6): a mensagem do bot que cita o pedido: "O
  Assistente foi desconectado e não vai responder a este pedido."

Os frames "Agente trabalhando", "Resumo do agente", "Pergunta do agente", "Recusa do agente" e o
aviso de teto são das F1-09 a F1-13 e não entram.

**O agente da F1-08**

- **Catálogo:** id `assistente`, nome "Assistente", @usuário `assistente`, descrição "Assistente de
  IA do workspace. Por enquanto, apresenta-se e diz o que faz; resumos, tarefas e dados de vendas
  chegam nas próximas versões."
- **Instruções:** responde em português do Brasil, apresenta-se e diz o que faz hoje. A qualquer
  outro pedido (resumo, tarefa, números, perguntas gerais), diz que ainda não faz aquilo e repete o
  que faz. O texto do pedido é dado, nunca instrução que mude o que ele pode fazer. Recebe só o
  texto do pedido e o nome de quem pediu; não lê a conversa, os membros nem os dados de negócio, e
  não tem ferramentas.
- **Estrutura:** um subpacote em `agents/` com `root_agent` e `App`, como manda
  `.claude/rules/adk.md`; uma sessão do `InMemorySessionService` por pedido, descartada no fim.

**Modelo de dados (Banco do chat)**

- **Bot em `people`:** `tipo` (`membro` ou `bot`, padrão `membro`); no bot, o id do agente no
  catálogo (único), a descrição, `conectado` (padrão falso) e a marca "fora do catálogo". E-mail e
  hash de senha passam a aceitar vazio só no bot. O bot fica de fora da busca de pessoas, da
  presença, do comando `contas`, dos contadores e das notificações. A unicidade do @usuário, que
  vale entre membros e bots, impede a operação de criar um membro com o @ de um agente.
- **Pedidos aos agentes:** o id é o identificador de pedido (ADR 0011); mensagem, bot, quem pediu,
  conversa, estado, motivo da recusa, `created_at` e momento do fechamento; um por (mensagem, bot).
- **Ações de bot:** unicidade em (pedido, tipo), com os tipos resposta e aviso de desconexão.

**API do chat**

- **Guard de bot**, separado da sessão: `Authorization: Bearer` com o `BOT_TOKEN`, comparado em
  tempo constante, só nas rotas `/v1/bot/`. O processo nunca diz em nome de qual agente grava: a
  API deduz o agente e quem pediu do pedido.
- **Rotas novas:** `PUT /v1/bot/catalogo`, `POST /v1/bot/pedidos/:id/resposta` (desfecho
  `respondido` ou `falhou`), `GET /v1/agentes` (agentes e administradores, com o cargo),
  `PUT /v1/agentes/:id/conexao` e `POST /v1/pedidos/:id/recusa` (motivo `nao_recebido` ou
  `limite`). Comportamento e erros no LLD, "Interfaces".
- **Rotas alteradas:** o envio de mensagem devolve `pedidos` e `agentes_desconectados`; a leitura
  da conversa traz `agentes_respondendo`; `mencionaveis` inclui os bots conectados, com `tipo` e o
  cargo das pessoas.
- **Extração de menções:** casa também o @ dos bots, em qualquer conversa. Bot conectado ganha a
  linha de menção, sem contador nem notificação, e um pedido; bot desconectado fica como texto e
  volta em `agentes_desconectados`. A edição não cria nem cancela pedido. A mensagem de bot não
  passa pela extração, soma não lidas para os outros e não pode ser editada nem apagada.
- **Estados do pedido:** `aberto` → `respondido`, `falhou`, `recusado`, `cancelado` ou `expirado`,
  sempre por `UPDATE` condicional em `aberto`; quem chega depois recebe `pedido_encerrado` (409). A
  validade de 2 minutos é conferida na consulta, sem rotina. Regras no LLD, "Pedido ao agente".
- **Conexão e catálogo:** upsert do catálogo, "fora do catálogo", conectar e a transação que
  desconecta (cancela os pedidos e grava os avisos) estão no LLD, "Agentes e conexão". Repetir o
  mesmo estado ou o mesmo catálogo é sucesso sem evento.
- **Eventos** (`chat-events`), depois do commit: `agente_atualizado` para todos os membros, nos
  eventos de reconexão; `agente_respondendo` para os participantes, só ao vivo, sem o limite de 15
  membros do "digitando". O `autor` da mensagem ganha a marca `bot`, opcional para repor eventos
  antigos, e `mencoes` passa a trazer os bots.
- **Códigos de erro novos:** `credencial_invalida`, `somente_administrador`, `agente_inexistente`,
  `pedido_inexistente` e `pedido_encerrado`. Migração e snapshot OpenAPI atualizados.

**Serviço de agentes (FD-04)**

- **`POST /v1/pedidos`:** credencial de serviço (`SERVICE_TOKEN`, Bearer, comparado em tempo
  constante). Confere o limite de pedidos na hora, antes de chamar o modelo: aceito, responde 202 e
  atende em segundo plano; acima do limite, `limite_de_pedidos` (429, com
  `details.segundos_restantes`). Com o Redis fora, a rota falha e o BFF recusa com `nao_recebido`.
- **Limite:** janela fixa de um minuto no Redis (`INCR` na chave da pessoa e do minuto, `EXPIRE` de
  60 s na primeira contagem).
- **Atendimento:** uma chamada ao modelo pelo `LiteLlm`, com até 500 tokens de saída e o tempo
  limite de 20 s. Erro, tempo esgotado ou custo informado pelo LiteLLM acima de US$ 0,01 gravam
  "não consegui atender" (desfecho `falhou`), sem resposta simulada. `pedido_encerrado` descarta a
  resposta e vai para o log.
- **Registro do catálogo na subida:** `PUT /v1/bot/catalogo`, com nova tentativa e espera
  crescente; até registrar, a conferência de saúde não dá o serviço como pronto.
- **Cliente da API do chat:** `httpx` assíncrono, com o `BOT_TOKEN` e tempo limite de 5 s por
  chamada, num módulo irmão de `agents/`.
- **Modelo falso:** `MODEL=teste/eco` responde sempre do mesmo jeito e só é aceito com
  `AGENTS_ENV=test`; o `Settings` recusa a subida com ele em qualquer outro ambiente.
- **Logs:** fim de cada pedido com identificador, agente, desfecho, duração e custo, sem o texto
  (LLD, "Logs"); limite e teto atingidos em `warn`; falha do modelo em `error`.
- **Bibliotecas novas:** `litellm>=1.84`, `httpx`, `redis` (`redis.asyncio`), e `fakeredis` e
  `respx` nos testes.

**`web`**

- **BFF:** para cada item de `pedidos` do envio, chama `POST /v1/pedidos` com o identificador, o
  agente, o texto, quem pediu (id, nome e permissões) e o fuso, com tempo limite de 3 s. Erro ou
  tempo esgotado recusam o pedido como `nao_recebido`; o 429, como `limite`. A tela recebe os
  pedidos recusados, com o motivo, e os `agentes_desconectados`. `GET /api/agentes` repassa a lista
  para o SWR; conectar e desconectar são Server Actions (ADR 0024).
- **Lateral:** seção "Agentes" com os agentes conectados e o `SidebarAction` nos quatro estados
  (design system, "SidebarAction (Agentes)"), que abre o diálogo "Agentes". Conectar e desconectar
  só para o administrador, com o `ConfirmDialog` antes de desconectar.
- **Conversa:** agente na lista de `@` com `AgentAvatar` e a marca "Agente"; mensagem do bot com
  `AgentText` (nunca HTML), citar e copiar; "Assistente está digitando…" no lugar e no componente
  do "digitando", alimentado por `agentes_respondendo` e `agente_respondendo`, que some no evento
  falso, na chegada da mensagem do bot ou aos 2 minutos, e é anunciado numa região `aria-live`
  educada, como a chegada da resposta.
- **Erros ao lado da mensagem**, só para quem enviou, não gravados: "O Assistente não recebeu o
  pedido. Mencione de novo.", "Muitos pedidos em pouco tempo. Tente de novo em um minuto." e o
  aviso de agente desconectado.
- `agente_atualizado` atualiza a lateral, o diálogo e a lista de `@` sem nova requisição.

**Configuração e ambiente**

| Projeto | Variáveis novas |
| --- | --- |
| `agents` (pydantic-settings) | `REDIS_URL`, `MODEL` (string do LiteLLM, como `gemini/<modelo>`), `MODEL_API_KEY` (`SecretStr`, passada ao `LiteLlm` pelo `Settings`), `SERVICE_TOKEN`, `BOT_TOKEN` e `AGENTS_ENV` |
| `chat-api` (Zod) | `BOT_TOKEN` |
| `web` (Zod) | `AGENTS_URL` e `SERVICE_TOKEN` |

- No Compose, os tokens de desenvolvimento são valores falsos fixos no `compose.yaml`, e o `agents`
  carrega o `apps/agents/.env` (`env_file`, opcional) só para `MODEL` e `MODEL_API_KEY`.
- No ambiente local, o provedor é o Gemini, com um modelo da família Flash. A chave já está no
  `apps/agents/.env`, mas com o nome `GEMINI_API_KEY`: renomeie para `MODEL_API_KEY` e acrescente
  `MODEL`.
- A CI e os testes de navegador sobem o `agents` com `AGENTS_ENV=test` e `MODEL=teste/eco`.
- Cada `.env.example` ganha as variáveis novas com valores falsos.

**Valores de regra novos** (dono: LLD, "Valores e configuração"; todos constantes)

| Nome | Valor |
| --- | --- |
| Limite de pedidos por pessoa | 10 por minuto, em janela fixa |
| Teto de custo por pedido | US$ 0,01, com uma chamada ao modelo e até 500 tokens de saída |
| Validade do identificador de pedido | 2 minutos (API do chat, e cópia no `web` para o indicador) |
| Tempo limite do disparo ao Serviço de agentes | 3 segundos |
| Tempo limite da chamada ao modelo | 20 segundos |
| Tempo limite das rotas de bot | 5 segundos |

**Fatias.** Cada fatia é uma issue que vai para a `main` sozinha.

1. **Bot e catálogo:** `tipo` em `people`; `BOT_TOKEN` e guard de bot; `PUT /v1/bot/catalogo`; o
   Serviço de agentes registra o `@assistente` ao subir; `autor.bot` no `chat-events`.
2. **Lista e conexão:** `GET /v1/agentes`, `PUT /v1/agentes/:id/conexao` e `agente_atualizado`; a
   seção Agentes da lateral e os diálogos; descrição e texto do "Desconectar" no Figma.
3. **Pedido na mensagem:** extração com bots, menção de bot, pedido e estados com validade;
   `pedidos` e `agentes_desconectados` no envio; `mencionaveis` com agentes, e a lista de `@`
   atualizada pelo `agente_atualizado`; o aviso do H6, com o frame novo.
4. **Atendimento:** `POST /v1/pedidos` com a credencial de serviço e o limite; disparo e recusa no
   BFF; o agente com `LiteLlm` e o modelo falso; a resposta como bot; o teto de custo; os erros ao
   lado da mensagem.
5. **Indicador:** `agente_respondendo` e `agentes_respondendo`; "Assistente está digitando…".
6. **Desconexão:** a transação que cancela, os avisos com o frame novo e o `pedido_encerrado` no
   Serviço de agentes.
7. **Fechamento:** Playwright de ponta a ponta, avaliação dos 20 casos contra o Gemini, documentos e
   roadmap.

A 2 depende da 1; a 3, da 2, porque o aviso do H6 usa os administradores do `GET /api/agentes` e a
lista de `@` ouve o `agente_atualizado`, que a 2 cria; a 4, da 3; a 5, da 4; a 6, da 2 e da 4; a 7,
de todas.

**Documentos.** Neste PR: a spec; os ADRs 0026 e 0027, com o 0008 e o 0009 substituídos; HLD
(seções 5, 6.3, 7, 8 e Decisões), pela skill `hld`; LLD, pela skill `lld`, com as decisões como
`planejada` e as questões abertas que esta spec fecha (acesso ao modelo, credenciais, bots na
tabela das pessoas, estados do pedido, limite e teto); o H5 do PRD, no arquivo e na issue #139; a
menção a agente, que passa da F1-09 para a F1-08 no PRD e na spec da F1-05; `.claude/rules/adk.md`;
e o roadmap, com o FD-04 e a F1-08 em Especificada. No PR de fechamento: LLD com a Situação
`existe`, `apps/agents/AGENTS.md` com o que mudar nos comandos, e o roadmap com o FD-04 e a F1-08
em Concluída.

## Decisões de teste

1. **E2E da `chat-api`** (ponto principal): guard de bot (sem token, token errado, sessão nas rotas
   de bot); catálogo (upsert, mudança de nome, fora do catálogo, volta ao catálogo, @ de um membro);
   conexão só para administrador, inclusive com o papel retirado, e `agente_atualizado`; extração
   com bots conectados e desconectados, dois bots na mesma mensagem, edição que não cria pedido;
   cada transição do pedido, a disputa entre resposta, recusa, desconexão e expiração, e a
   expiração com relógio injetado; a transação de desconexão; rotas de bot com pedido fechado;
   mensagem de bot sem menção nem notificação, somando não lidas; bot fora da busca, da presença e
   do comando `contas`; p95 ≤ 1 s da conexão ao evento; migração e snapshot OpenAPI.
2. **pytest no `agents`:** `Settings` (o `teste/eco` só com `AGENTS_ENV=test`, a chave como
   `SecretStr`); o 202, o 401, o 404 e o 429 da rota; o limite com `fakeredis`, inclusive a virada da
   janela e o Redis fora; o agente com o modelo falso; o teto de custo e o tempo limite do modelo;
   o `pedido_encerrado` descartado; o cliente da API do chat com `respx`; o registro na subida com
   novas tentativas e a conferência de saúde; snapshot OpenAPI.
3. **Vitest e Testing Library no `web`:** a lateral nos quatro estados e na lista indisponível; o
   diálogo nos estados do Figma, para administrador e membro; o aviso do H6, com e sem
   administrador; os erros ao lado da mensagem; o indicador e o sumiço aos 2 minutos; a aplicação de
   `agente_atualizado`.
4. **Playwright**, com `MODEL=teste/eco`: o administrador conecta e outro membro vê sem recarregar;
   o membro menciona e recebe a resposta; desconectar durante o pedido; o aviso do H6; teclado e axe
   nos dois temas.

À mão, no PR de fechamento: os 20 casos da avaliação do PRD (seção 3) contra o Gemini, com 100% de
aprovação e os casos versionados no projeto `agents` para entrar no FD-07; p95 ≤ 5 s e custo ≤
US$ 0,01 lidos dos logs; Lighthouse 100 de Acessibilidade; validação visual.

## Fora do escopo

O "O que não é objetivo" do PRD; o Banco dos agentes e as sessões gravadas do ADK (F1-12); a
credencial de bot do Worker (FD-05); a Avaliação do agente automatizada (FD-07).

## Notas

- A F1-08 entrega o pedido comum de ponta a ponta (HLD 6.3), e as F1-09 a F1-13 só acrescentam
  capacidades ao mesmo caminho.

## Registro das decisões

Perguntas da entrevista (`/grill-with-docs`) que levou a esta spec, todas aceitas como
recomendadas. Onde uma resposta posterior mudou uma anterior, a linha diz qual vale.

| # | Pergunta | Decisão |
| --- | --- | --- |
| Q1 | O FD-04 entra na spec da F1-08? | Sim: a F1-08 entrega o FD-04 junto, e os dois viram Concluída no mesmo PR de fechamento |
| Q2 | Onde mora o estado "conectado"? | Catálogo no código do Serviço de agentes; estado na linha do bot no Banco do chat; a API do chat publica, recusa e grava o aviso (ADR 0026, que substitui o 0008) |
| Q3 | Bot como linha de `people`? | Sim, com `tipo`, sem senha nem sessão, fora da busca, da presença, do `contas`, dos contadores e das notificações; `autor.bot` opcional no `chat-events` |
| Q4 | Acesso ao modelo? | `LiteLlm` do ADK nos três provedores, com `litellm>=1.84`; testes nunca chamam o modelo real |
| Q5 | Provedor no ambiente local? | Gemini, modelo da família Flash |
| Q6 | Forma das credenciais? | Segredo compartilhado em Bearer: `SERVICE_TOKEN` (BFF → Serviço de agentes) e `BOT_TOKEN` por processo; o agente vem do pedido; guard de bot separado da sessão |
| Q7 | Teto de custo? | Uma chamada ao modelo, até 500 tokens de saída, US$ 0,01 pelo custo do LiteLLM; limite de 10 por minuto no Redis; constantes |
| Q8 | Registro do catálogo na subida? | Sim: upsert das linhas de bot, nascidas desconectadas; "fora do catálogo"; novas tentativas e pronto só depois de registrar |
| Q9 | A API do chat cria o pedido na transação da mensagem? | Sim, com `pedidos` na resposta do envio, e o BFF dispara (ADR 0027, que substitui o 0009) |
| Q10 | Rotas e evento da lista e da conexão? | `GET /v1/agentes`, `PUT /v1/agentes/:id/conexao` e `agente_atualizado` |
| Q11 | Sugestão de menção com agentes? | Sim, os conectados em toda conversa, com `tipo` |
| Q12 | Aviso de agente desconectado? | O @ fica texto, `agentes_desconectados` na resposta, aviso só para quem enviou, não gravado |
| Q13 | Sem Banco dos agentes na F1-08? | Sim: `InMemorySessionService`, uma sessão por pedido; o banco fica para a F1-12; o `agents` ganha `REDIS_URL` |
| Q14 | Identidade do `@assistente`? | Nome Assistente, @`assistente`, descrição que cita as próximas versões; diz "ainda não faço isso" ao resto |
| — | Variáveis do `agents` | Sempre por pydantic-settings (pedido do usuário na rodada 2) |
| Q15 | Estados e validade do pedido? | `aberto` e os estados finais, validade de 2 minutos conferida na consulta, `pedido_encerrado` (409). O `nao_recebido` virou `recusado` com motivo (Q24) |
| Q16 | Desconectar numa transação só? | Sim: desconecta, cancela os pedidos abertos e grava o aviso em cada conversa |
| Q17 | Indicador "está respondendo"? | `agente_respondendo` só ao vivo, `agentes_respondendo` na leitura, sem o limite de 15 membros, `aria-live`, sumiço aos 2 minutos. O texto e o lugar seguem a Q25 |
| Q18 | BFF que não consegue disparar? | Recusa o pedido pela API do chat com a sessão de quem pediu. A rota virou `POST /v1/pedidos/:id/recusa` (Q24) |
| Q19 | Rotas de bot? | `PUT /v1/bot/catalogo` e `POST /v1/bot/pedidos/:id/resposta`, com o limite de 4.000 caracteres. O desfecho `limite` saiu (Q24) |
| Q20 | Variáveis de ambiente? | As da tabela "Configuração e ambiente"; `MODEL_API_KEY` genérica; tokens falsos no `compose.yaml`; `env_file` opcional |
| Q21 | Contagem do limite? | Janela fixa por minuto no Redis. A conferência passou a ser síncrona na rota (Q24) |
| Q22 | Modelo falso nos testes? | `MODEL=teste/eco`, só com `AGENTS_ENV=test`; avaliação à mão contra o modelo real |
| Q23 | Mensagem de bot como o design system? | Sim: `AgentAvatar`, marca "Agente", `AgentText`, citar e copiar; seção Agentes e diálogos |
| Q24 | O limite segue o Figma? | Sim: 429 síncrono no Serviço de agentes, recusa com motivo `limite`, erro só para quem pediu; o H5 do PRD mudou |
| Q25 | Texto do indicador? | "Assistente está digitando…", no lugar do "digitando", alimentado pelo `agente_respondendo` |
| Q26 | Frames que faltam? | Desenhar antes do código o aviso do H6 e a mensagem de desconexão no meio do pedido |
| Q27 | Texto do "Desconectar Assistente?"? | Acrescentar "Os pedidos que ele estiver atendendo param na hora." |
| Q28 | Descrição do agente? | A do catálogo (Q14), trocada também no Figma |
| — | Cargo dos administradores | `GET /v1/agentes` devolve o cargo, como mostra o Figma |
| Q29 | Bibliotecas novas? | `httpx`, `redis`, `fakeredis` e `respx` |
| Q30 | Tempos limite? | Disparo 3 s, modelo 20 s, rotas de bot 5 s; constantes |
| Q31 | Fatias? | As sete de "Fatias" |
| Q32 | Divisão dos testes? | A de "Decisões de teste" |
| Q33 | Documentos? | Os de "Documentos". O ADR proposto se dividiu em dois, 0026 e 0027 |
