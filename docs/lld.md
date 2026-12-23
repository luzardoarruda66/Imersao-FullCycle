# LLD — Full Cycle Chat

2026-12-23 · Luiz Carlos · Status: rascunho · HLD: [hld.md](hld.md)

**Onde mora cada fato**

| Fato | Dono |
| --- | --- |
| Arquitetura, contêineres, integrações e motivos | [HLD](hld.md) |
| Decisões com porquê | `docs/adr/`, com o índice na seção "Decisões" deste documento e do HLD |
| Escopo e público | [Product brief](product-brief.md) |
| Vocabulário | [GLOSSARY.md](../GLOSSARY.md), na raiz |
| Linguagem visual (cores, componentes, microtexto) | [Figma](https://www.figma.com/design/GXeHfkmxrSH9mGMHTweQSP/slack--Copy-) |
| Contrato REST da API do chat | `apps/chat-api/openapi.json`, gerado pelo `@nestjs/swagger` (`pnpm openapi`); o teste E2E falha quando ele fica velho |
| Contrato REST do Serviço de agentes | `apps/agents/openapi.json`, gerado pelo FastAPI (`uv run openapi`); o teste falha quando ele fica velho |
| Catálogo de códigos de erro | Os snapshots OpenAPI, como enum na resposta de erro de cada rota (`apps/chat-api` e `apps/agents`: existe; o BFF não tem snapshot) |
| Eventos do WebSocket | Schemas Zod e tipos em `packages/chat-events/` (`diagnostico`, `mensagem_criada`, `conversa_visivel`, `pronto` e `perdido` existem, `contagem_atualizada` e `digitando` existem, `mensagem_editada` e `mensagem_apagada` existem, `notificacao_criada`, `notificacao_atualizada`, `notificacao_removida` e `notificacoes_lidas` existem, `agente_atualizado` e `agente_respondendo` existem; os outros, com as funcionalidades que os emitem) |
| Schema do Banco do chat | `apps/chat-api/migrations/`, migrações do TypeORM |
| Schema do Banco dos agentes | A definir |
| Schema do Banco de negócio | Script de carga em `apps/agents/scripts/` (planejado) |
| Schema das variáveis de ambiente | `apps/chat-api/src/config/env.ts` e `apps/web/src/server/config.ts` (Zod), com `apps/chat-api/.env.example`; `apps/agents/src/agents_service/config.py` (pydantic-settings), com `apps/agents/.env.example` |
| Práticas e comandos | `apps/*/AGENTS.md`, um por app (`web`, `chat-api` e `agents`), apontados pelo `AGENTS.md` da raiz; as regras de framework ficam em `.claude/rules/`, apontadas por esses arquivos |

Os snapshots OpenAPI ficam gravados no repositório, e a CI falha quando o código muda o contrato
sem atualizar o snapshot.

## 1. Estrutura do código

Um repositório com três aplicações implantadas separadamente (HLD, seção 5) e um pacote de tipos
compartilhado. `web`, `chat-api` e `chat-events` são projetos pnpm independentes, cada um com o
seu lockfile, sem workspace ([ADR 0017](adr/0017-projetos-pnpm-independentes.md)); `chat-events`
entra em `web` e em `chat-api` como dependência `file:../../packages/chat-events`, e um serviço do
Compose o recompila a cada mudança (seção 10, "Ambiente de desenvolvimento"). O projeto `agents` é gerenciado pelo uv.

```
apps/
  web/            Frontend/BFF (Next.js)                              existe
  chat-api/       API do chat (NestJS): REST, WebSocket e o comando   existe
                  de contas e permissões (HLD, seção 2)
    migrations/   migrações do Banco do chat                          existe
  agents/         Serviço de agentes e Worker (Python + ADK),         existe (o Worker,
                  dois processos do mesmo projeto                     planejado)
    src/agents_service/
      agents/     um subpacote por agente do ADK (seção 2)            existe (`assistente`)
    scripts/      script de carga do Banco de negócio                 planejada
packages/
  chat-events/    schemas e tipos dos eventos do WebSocket, usados    existe
                  por chat-api e web
docs/             HLD, LLD, ADRs, brief
```

| Papel | Escolha | Por quê |
| --- | --- | --- |
| Frontend/BFF | Next.js com App Router | Next.js: HLD, seção 5 ([ADR 0002](adr/0002-next-bff-websocket-direto.md)); App Router: a definir |
| Leituras no cliente que o tempo real altera | SWR | A definir |
| Tempo real, no servidor e no cliente | Socket.IO | [ADR 0019](adr/0019-socket-io-tempo-real.md) |
| Cliente do Redis na API do chat | `ioredis` | Tem os Streams, que guardam os eventos por pessoa, e reconecta sozinho |
| API do chat | NestJS | HLD, seção 5 |
| ORM e migrações do Banco do chat | TypeORM | [ADR 0018](adr/0018-typeorm-api-do-chat.md) |
| Snapshot do contrato da API do chat | `@nestjs/swagger` | Gera o OpenAPI a partir do código |
| Sessão, cookie e guard de autenticação da API do chat | `@nestjs/authentication` | Cobre o cookie de sessão, o guard global com `@Public()` e o handshake do WebSocket sobre a sessão no Banco do chat ([ADR 0016](adr/0016-sessao-na-api-do-chat.md)), sem escrever a autenticação à mão |
| Hash de senha | scrypt, pelo `PasswordHasher` do `@nestjs/authentication` | [ADR 0023](adr/0023-scrypt-hash-de-senha.md) |
| Teto de requisições por IP | `@nestjs/throttler`, em memória | Pacote oficial do Nest; o teto por IP não precisa do Redis |
| Gerenciador dos projetos TypeScript | pnpm, um projeto por pasta, sem workspace | [ADR 0017](adr/0017-projetos-pnpm-independentes.md) |
| Agentes | Python + Google ADK | [ADR 0003](adr/0003-agentes-python-google-adk.md) |
| HTTP do Serviço de agentes | FastAPI próprio, com as rotas chamando o `Runner` do ADK | A definir |
| Gerenciador do projeto Python | uv | A definir |
| Fila de pedidos demorados | A definir | — |
| Acesso ao modelo, trocável por configuração (HLD, seção 2) | `LiteLlm` do ADK nos três provedores, com `litellm>=1.84` | Um caminho só: trocar de provedor é trocar o valor de `MODEL` e da chave, sem código. A versão mínima vem do alerta de segurança do ADK sobre as versões 1.82.7 e 1.82.8 do LiteLLM. A chave sai do `Settings` e é passada ao `LiteLlm`, porque só o módulo de configuração lê o ambiente ("Configuração") |
| Sessões do ADK no pedido comum de uma rodada (F1-08) | `InMemorySessionService`, uma sessão por pedido, descartada no fim | O pedido da F1-08 não continua depois da resposta; a sessão gravada entra com a pergunta pendente (F1-12) |
| Cliente HTTP do Serviço de agentes para a API do chat | `httpx`, assíncrono | Já vem com o ecossistema do FastAPI e tem cliente assíncrono com tempo limite por chamada |
| Cliente do Redis no Serviço de agentes | `redis` (`redis.asyncio`) | Cliente oficial, assíncrono, para o contador de pedidos |
| Dublês nos testes do projeto Python | `fakeredis` e `respx` | Os testes do `agents` rodam sem outro serviço ("Ambiente de desenvolvimento"): o `fakeredis` faz o papel do Redis, e o `respx` o da API do chat no `httpx` |
| Geração do PDF | A definir | — |
| Acesso ao Banco dos agentes e migrações | A definir (necessário a partir da F1-12) | — |
| Validação de entrada e das variáveis de ambiente, nos projetos TypeScript | Zod | Standard Schema: o mesmo tipo de schema no pipe do Nest, no `ConfigModule` e nas Server Actions do `web` |
| Validação das variáveis de ambiente, no projeto Python | pydantic-settings | Padrão do ecossistema FastAPI: um `BaseSettings` tipado, validado pelo Pydantic que o FastAPI já usa |
| Lint, formatação, tipos e testes do projeto Python | ruff, mypy (estrito) e pytest com pytest-asyncio | A definir |
| Parser da conferência de somente leitura | A definir | — |
| Log estruturado | A definir. No Serviço de agentes, por enquanto, o `logging` da biblioteca padrão com um formatador JSON (`apps/agents/src/agents_service/logs.py`) | Provisório: cumpre os logs estruturados ("Logs") sem dependência nova, até a escolha da biblioteca |
| Testes de navegador | Playwright | A imagem oficial roda num contêiner próprio, sem instalar navegador nas imagens das apps (seção "Ambiente de desenvolvimento") |
| Testes unitários e de componente do `web` | Vitest, React Testing Library e jsdom | Recomendação do guia de testes do Next 16.4, e o mesmo runner da API do chat. O Vitest não renderiza Server Components `async`; esses e os fluxos entre telas ficam com o Playwright |

## 2. Componentes e dependências

Os tipos de peça de cada aplicação, o que cada tipo pode chamar e o diagrama das dependências
permitidas estão a definir, assim como os módulos de domínio da API do chat e do projeto `web`.
No projeto `agents`, cada agente é um subpacote de `src/agents_service/agents/`
([ADR 0026](adr/0026-conexao-do-agente-no-banco-do-chat.md)), com tudo o que é só dele; a estrutura interna
está em `.claude/rules/adk.md`. O código usado por mais de um agente fica fora de `agents/`, em
módulos irmãos dentro de `agents_service/`. O que já vale vem do HLD: a API do chat reconhece o
pedido e o BFF o dispara ([ADR 0027](adr/0027-api-do-chat-reconhece-o-pedido.md)), o agente grava pela API do chat como bot
([ADR 0010](adr/0010-agente-grava-como-bot.md)) e o Worker nunca chama o modelo (HLD, seção 5).

### Integrações externas

**Armazenamento de objetos (S3)** — usado pelo Worker (gravar) e pela API do chat (URL). Situação: `planejada`.

| Operação | Recebe | Devolve | Garante |
| --- | --- | --- | --- |
| Gravar PDF | Chave e arquivo | Nada | Regravar a mesma chave substitui o arquivo; uma nova tentativa do Worker não duplica |
| Gerar URL de download | Chave e validade | URL assinada | Vencida a validade (`validade da URL do PDF`), a URL recusa |

**Fila de pedidos demorados** — o Serviço de agentes enfileira e o Worker consome. Situação: `planejada`.

| Operação | Recebe | Devolve | Garante |
| --- | --- | --- | --- |
| Enfileirar | Identificador de pedido e consulta já conferida | Nada | Enfileirar duas vezes o mesmo identificador gera uma tarefa só |
| Consumir | — | Uma tarefa ao Worker | Se o Worker falha, a tarefa volta à fila até `tentativas do Worker` |

**Eventos por pessoa (Redis)** — usado pela API do chat para a reconexão (HLD 6.2). Situação: `existe`.

| Operação | Recebe | Devolve | Garante |
| --- | --- | --- | --- |
| Guardar evento | Pessoa e evento | Identificador crescente por pessoa | A ordem dos identificadores é a ordem dos eventos daquela pessoa |
| Ler desde | Pessoa e último identificador confirmado | Os eventos seguintes, ou "perdido" | "Perdido" quando o identificador já saiu da `retenção dos eventos de reconexão`, ou quando o armazenamento foi perdido; o cliente então recarrega pelo histórico |

- **Identificador.** `época`, instante e sequência, com o instante tirado do `Clock` da API, para o
  teste controlar a retenção. Os eventos de uma pessoa ficam num Redis Stream só dela.
- **Retenção.** Cada gravação apara os eventos mais velhos que a `retenção dos eventos de
  reconexão`, e a chave da pessoa expira depois do mesmo prazo sem gravação.
- **Perdido** é a resposta quando o identificador traz outra época, quando o instante dele é mais
  velho que a retenção em relação ao agora, e quando a leitura falha.
- **Época.** Um valor aleatório guardado no próprio Redis e lido a cada conexão. Se o Redis perdeu
  os dados, ele não existe mais e nasce outro, o que invalida todo identificador antigo. Quando
  uma gravação no Redis falha, a época é trocada assim que o Redis voltar a responder: o evento
  que não foi guardado nunca vira um buraco silencioso.
- **Primeira conexão da aba** (sem último evento): não há reposição; o servidor devolve `pronto`
  com o identificador atual da pessoa, ponto de partida da aba. O identificador nunca é
  anterior ao instante da conexão (sem eventos recentes, é `época-instante-0`), para que a
  retenção também valha para a aba que não recebeu nada. Com o Redis fora, `pronto` leva `ultimo_evento` nulo, e
  o cliente guarda a marca `indisponivel`: na reconexão seguinte o servidor, que não a entende,
  responde `perdido`.
- **Reposição.** A conexão entra na sala da pessoa e, até a reposição acabar, também numa sala de reposição, que fica de fora da entrega ao vivo; um registro em memória guarda, por conexão e sem entregar, os eventos ao vivo que
  chegam. Reenvia em ordem o que veio depois do último evento confirmado e então libera os guardados
  com identificador maior que o último reenviado, e depois `pronto`. Nenhum evento sai duas vezes
  nem fora de ordem.
- **Publicação.** Serializada por pessoa: a ordem de saída é a ordem de gravação. Com o Redis fora,
  o evento sai ao vivo sem ser guardado, e a época troca (acima). O handshake e a entrega ao vivo
  não dependem do Redis estar de pé.
- **Mensagens do servidor ao cliente.** `evento` (envelope: identificador, tipo, dados, momento),
  `pronto` e `perdido`. O cliente informa o último evento confirmado no `auth` do handshake
  (`ultimo_evento`).

**Contadores (Redis)** — usados pelo Serviço de agentes (HLD 6.3). Situação: `existe`, menos a
operação "Somar custo", `planejada`.

| Operação | Recebe | Devolve | Garante |
| --- | --- | --- | --- |
| Conferir e contar pedido | Pessoa | Permitido, ou negado com os segundos até a virada da janela | Nega acima do `limite de pedidos por pessoa`. Janela fixa de um minuto: numa transação só, a chave da pessoa e do minuto (`pedidos:<id da pessoa>:<minuto desde a época>`) nasce com prazo de 60 s (`SET NX EX`) e é somada (`INCR`), para a contagem nunca ficar sem prazo. O pedido negado também conta. Os segundos restantes vão de 1 a 60, até o fim do minuto corrente |
| Somar custo | Pedido e custo | Se o teto foi atingido | Compara com o `teto de custo por pedido`. O pedido comum faz uma chamada só ao modelo, e o teto é conferido em memória, sem o Redis; a operação entra com os pedidos de mais de uma chamada |

Com o Redis fora, as operações de contadores falham e o pedido é recusado (HLD, seção 8, "Erros,
novas tentativas e idempotência"). O cliente do Redis do Serviço de agentes desiste depois do
`tempo limite do Redis no Serviço de agentes`, para a recusa chegar ao BFF antes do `tempo limite do
disparo ao Serviço de agentes`.

**Provedor do modelo (LiteLLM)** — usado pelo Serviço de agentes (HLD 6.3). Situação: `existe`.

| Operação | Recebe | Devolve | Garante |
| --- | --- | --- | --- |
| Gerar resposta | Instruções do agente, texto do pedido e teto de tokens de saída | Texto e custo da chamada | Desiste depois do `tempo limite da chamada ao modelo`; erro ou tempo esgotado viram o desfecho `falhou` ("Pedido ao agente"). Nunca há resposta simulada: o modelo falso (`MODEL=teste/eco`) só é aceito com `AGENTS_ENV=test`, e o `Settings` recusa a subida com ele em qualquer outro ambiente. O custo é o que o `cost_per_token` do LiteLLM calcula dos tokens de entrada e de saída que a resposta informa; um modelo sem preço conhecido pelo LiteLLM conta como teto atingido, porque o teto não pode ser conferido; o mesmo vale para a resposta sem contagem de tokens. Resposta cortada (fim diferente da parada normal) é erro do modelo, mesmo com texto parcial. O raciocínio do modelo vai desligado, para não gastar os tokens de saída. As novas tentativas do LiteLLM ficam desligadas: uma chamada só por pedido |

## 3. Conceitos transversais de implementação

### Segurança

- **Cookie de sessão:** nome `sid`, `HttpOnly`, `Secure` e `SameSite=Lax`. O `Domain` vem da
  configuração: o domínio pai em produção, para valer nos subdomínios (HLD 6.1), e vazio no
  ambiente local, onde o cookie de `localhost` vale para o `web` e para a `chat-api`, porque cookie
  não depende de porta. O prefixo `__Host-` fica de fora porque proíbe o `Domain`.
- **CSRF:** as mutações do navegador são Server Actions, que comparam `Origin` com `Host`
  ([ADR 0024](adr/0024-server-actions-nas-mutacoes.md)); somado ao `SameSite=Lax`, é a defesa. A
  API do chat ignora o cookie numa escrita vinda de outra origem, mas a chamada do BFF chega sem
  `Origin` e passa por essa conferência: por isso a defesa fica no BFF.
- **Identificador de sessão:** um token aleatório no cookie; o Banco do chat guarda só o SHA-256
  dele, no formato do `@nestjs/authentication`. Quem lê o banco não consegue montar um cookie
  válido.
- **Senha:** guardada com o scrypt do `PasswordHasher` ([ADR 0023](adr/0023-scrypt-hash-de-senha.md)).
  Com e-mail inexistente, a conferência roda contra um hash falso, para o tempo de resposta não
  revelar quem tem conta.
- **Limite de tentativas de login:** a chave é o e-mail normalizado mais o IP. O contador de erros
  seguidos fica numa tabela própria, e não na linha da pessoa, porque e-mail inexistente também
  conta: sem isso, a falta de espera revelaria quem não tem conta. A regra está em "Sessão e
  login"; os números, em "Valores e configuração". Além dele, o `@nestjs/throttler` põe um teto
  por IP na rota de entrar (`teto de tentativas de entrar por IP`), contra quem testa muitos
  e-mails de um IP só.
- **Origem do IP:** o BFF manda o IP do navegador em `X-Forwarded-For`, e a API do chat confia
  nesse cabeçalho só quando a chamada vem da rede interna (`trust proxy` restrito). Como o BFF
  obtém o IP atrás do proxy da PaaS está a definir, porque depende da PaaS escolhida (HLD,
  seção 12).
- **Participação em canal privado e conversa direta:** um serviço só, no módulo de conversas, a
  confere, e toda rota que lê ou escreve numa conversa o chama. O WebSocket entrega por pessoa e
  não o usa: quem publica o evento o chama para escolher os destinatários. No módulo de conversas, quem faz isso é o
  `ConversationEvents`: o canal público alcança todos os membros, e o canal privado e a conversa direta, só os
  participantes. Quem não participa recebe a mesma resposta de uma conversa que não existe, para que a
  resposta não revele que o canal privado existe. Canal público não exige convite.
- **Credenciais de bot e de serviço (F1-08, `existe`):** segredos compartilhados, enviados no
  `Authorization: Bearer` e comparados em tempo constante.
  - *Credencial de serviço* (`SERVICE_TOKEN`): o BFF a apresenta ao Serviço de agentes, que recusa
    qualquer outra chamada com `credencial_invalida` (401). Tem no mínimo 32 caracteres, como a de
    bot, porque é a única barreira da rota que gasta o modelo.
  - *Credencial de bot* (`BOT_TOKEN`): uma por processo, e não por agente (o Serviço de agentes; o
    Worker ganha a dele na FD-05). Um guard de bot da API do chat, separado da sessão, cobre só as
    rotas `/v1/bot/`, e a sessão não abre nenhuma delas. O processo não escolhe em nome de qual
    agente grava: a API deduz o agente e quem pediu do identificador de pedido
    ([ADR 0011](adr/0011-identificador-de-pedido.md)), que toda ação de bot leva, menos o registro
    do catálogo.
- **Dados de negócio no tempo real:** uma mensagem marcada "dados de negócio" é emitida pelo
  WebSocket pessoa a pessoa. Quem tem permissão de dados recebe o evento com o conteúdo; os outros
  membros recebem o evento com a versão bloqueada. O evento guardado nos eventos de reconexão
  segue a mesma regra, por pessoa. Mensagens sem a marca saem num evento só para a conversa
  ([ADR 0020](adr/0020-dados-de-negocio-pessoa-a-pessoa.md); depende de mudança no HLD). Se uma
  função única monta a mensagem para cada destinatário (histórico, REST, evento e notificação)
  está a definir.

### Concorrência e idempotência

- **Envio de mensagem (`existe`):** unicidade em (autor, identificador gerado no cliente). A inserção tolera
  o conflito: se o identificador já existe, a API devolve a mensagem já gravada, com o mesmo
  status de sucesso, e não gera de novo menções, notificações, contadores nem eventos.
- **Ação de bot:** unicidade em (identificador de pedido, tipo de ação). Tipos: resposta, pergunta
  ao usuário, aviso de início, entrega do PDF, criação de tarefa, aviso de desconexão. A repetição devolve o que já foi
  gravado, sem nova mensagem, tarefa ou notificação.
- **Contadores de não lidas e de menções:** um registro por pessoa e conversa, somado de forma
  atômica na transação da mensagem (incremento no próprio `UPDATE`, sem ler antes) e zerado quando
  a pessoa lê ([ADR 0021](adr/0021-contadores-gravados.md)). A linha da pessoa na conversa nasce
  na primeira mensagem de outra pessoa depois que ela passou a participar (no canal público,
  participar é existir como membro do workspace), e nada é preenchido para trás: mensagem
  anterior à linha nunca vira não lida. O autor da mensagem não soma contador para si.
- **Última leitura:** só avança. A atualização é condicional: grava só se a nova posição for
  posterior à gravada; uma posição igual ou anterior, vinda de uma aba atrasada, não muda nada,
  não altera os contadores e não publica evento.
- **Contadores na leitura.** Quando a posição avança, a mesma transação recalcula `nao_lidas`
  como o número de mensagens de outras pessoas depois da posição (zero quando ela é a última
  mensagem) e `mencoes` como o número de menções à pessoa depois dela (as linhas da tabela de menções). O
  `UPDATE` trava a linha, então a mensagem que está sendo gravada espera e entra na conta.
  Uma leitura nunca deixa um contador negativo.
- **Menção, edição e exclusão (F1-05).** Todas gravam na mesma transação da mensagem e usam a mesma
  extração do texto: os `@usuário` válidos (`formato do @usuário`) que casam com os participantes da
  conversa; o resto fica como texto, e o autor nunca conta para si.
  - *Envio:* uma linha de menção por pessoa e mensagem, mesmo que citada duas vezes; soma 1 a
    `mencoes` de cada mencionado, junto com o `nao_lidas` que a mensagem já soma.
  - *Edição:* só pelo autor, até `prazo para editar e apagar` depois do `created_at`, contado pelo
    relógio da API. Texto igual ao gravado não muda nada nem publica. Recalcula as menções: quem
    entrou soma 1 e quem saiu desconta 1 em `mencoes`, **só para quem ainda não leu a mensagem** (a
    mensagem é posterior à posição de leitura da pessoa), porque `mencoes` conta as menções depois
    da leitura; quem já era mencionado não muda. A atualização é condicional em `deleted_at` vazio.
  - *Exclusão:* só pelo autor e no mesmo prazo. Zera o texto, grava `deleted_at`, remove as menções
    e desconta 1 de `nao_lidas` de quem ainda não leu a mensagem e de `mencoes` de cada mencionado
    que também não leu, nunca abaixo de zero. Condicional em `deleted_at` vazio: apagar de novo
    devolve sucesso sem alterar nem publicar, e duas exclusões simultâneas descontam uma vez.
  - *Contra a leitura:* edição, exclusão e leitura travam a linha do contador, então a leitura
    que roda depois não conta a mensagem apagada e a exclusão que roda depois desconta só de quem
    não leu.
  - *Agentes (F1-08):* a extração também casa o @usuário dos bots, em
    qualquer conversa, sem exigir participação. O bot **conectado** ganha a linha de menção, que não
    soma contador nem cria notificação, e um pedido por bot na mesma transação ("Pedido ao agente").
    O @ do bot **desconectado** fica como texto, sem menção nem pedido, e volta na resposta do envio
    em `agentes_desconectados`; o bot fora do catálogo fica como texto, sem aviso, porque nenhum
    administrador pode conectá-lo. Para a regra do "forma mais longa" valer igual, membros e bots
    entram no mesmo conjunto de @usuários conhecidos. Na transação da mensagem, a linha de cada bot
    conectado é relida com trava compartilhada, em ordem de id: uma desconexão concorrente espera o
    commit (e então alcança o pedido novo), o bot que já tinha sido desconectado vai para o fim de
    `agentes_desconectados`, e o que saiu do catálogo fica como texto. A edição não cria nem cancela pedido e não toca as linhas de menção de
    bot: o recálculo das menções vale só para membros, e um @ de bot acrescentado na edição fica
    como texto. A exclusão remove todas as menções, inclusive as de bot, e não apaga o pedido nem a
    resposta. A mensagem de bot não passa pela extração.
- **Pedido (F1-08, `existe`).** Toda saída do estado aberto é um `UPDATE` condicional em
  `estado = aberto`: a resposta do bot, a recusa do BFF, a desconexão e a expiração disputam a
  mesma linha, e só a primeira vale. Quem perde recebe `pedido_encerrado` e não grava nada. A
  desconexão fecha os pedidos e grava os avisos na transação que desconecta o bot.
- **Ordem das travas dos bots (F1-08, `existe`).** Envio, resposta, desconexão, catálogo, edição e
  exclusão travam na mesma ordem, para nenhum par se esperar em ciclo:
  - *Linhas de bot* antes dos pedidos e sempre em ordem de id quando são várias. O registro do
    catálogo trava numa consulta só todas as que vai mudar, com `FOR NO KEY UPDATE`, e não
    `FOR UPDATE`: a resposta do bot, que já segura o pedido, grava uma mensagem com chave estrangeira
    para a linha dele e não pode esperar por quem vai cancelar esse pedido. Dois registros ao mesmo
    tempo são serializados por um `pg_advisory_xact_lock`.
  - *Pedidos* em ordem de id quando são vários: a desconexão e a leitura da conversa, que grava os
    vencidos, alcançam as mesmas linhas por índices diferentes, e sem a ordem a trava seguiria o
    plano de cada consulta.
  - *Mensagens* antes dos contadores: a desconexão grava todos os avisos e ações e só depois soma as
    não lidas, porque citar trava a mensagem do pedido, e a exclusão e a edição travam a mensagem
    antes dos contadores.
  - *Contadores* em ordem de pessoa, conversa a conversa.

- **Notificações (F1-06, `existe`).** Uma por (pessoa, mensagem), criada na transação da
  mensagem para quem é mencionado e para o outro participante da conversa direta; o autor nunca é
  notificado, e nada é criado para trás. Na edição, a menção que entra cria a notificação só para
  quem ainda não leu a mensagem; a que sai a remove, ou, em conversa direta, só tira a marca de
  menção. A exclusão remove as da mensagem. Ficam lidas quando a leitura da conversa alcança a
  mensagem (na mesma transação), no clique ou em marcar tudo, que alcança as existentes até a mais
  recente que o cliente informa e não toca o estado de leitura. O trecho é montado na leitura, e a
  edição e a exclusão reescrevem o dos eventos guardados. O bot
  nunca é notificado, e a mensagem de bot não cria notificação; ela soma `nao_lidas` para os
  outros participantes como qualquer mensagem.

### Transações

O que precisa ser atômico é do HLD (seção 7, "Regras que pesam no desenho"): a mensagem com as
menções, as notificações e os contadores; a tarefa com a notificação dela. O evento só sai depois
do commit, por publicação direta, sem tabela de saída
([ADR 0025](adr/0025-publicacao-direta-depois-do-commit.md)): o código que grava devolve o controle
só depois da transação confirmada e então chama a publicação, que nunca roda dentro da transação.
A regra geral de onde a transação começa e como passa de um módulo a outro está a definir. Nos
pedidos aos agentes (`existe`), ela começa no serviço que recebe o comando (o envio, a resposta do
bot, a conexão, o registro do catálogo), e as peças de outros módulos recebem o `EntityManager`
dela, sem abrir transação própria; as leituras no meio dela também usam esse `EntityManager`. Quem
chamou publica os eventos depois do commit.

### Erros

- Corpo de erro nas três APIs (BFF, API do chat, Serviço de agentes):
  `{ "error": { "code": "...", "message": "...", "details": ... } }`. O `code` é estável; o
  `message` é para pessoas.
- O catálogo de códigos fica nos snapshots OpenAPI, como enum na resposta de erro de cada rota.
- Os códigos são em português, em `snake_case` (`credenciais_invalidas`).
- Na API do chat, um filtro global `@Catch()` traduz toda exceção, inclusive as do próprio
  framework, nesse corpo. No Serviço de agentes (`existe`), os exception
  handlers do FastAPI fazem o mesmo: a exceção de erro da app vira o corpo com o código dela, a
  entrada fora do schema vira `dados_invalidos` (400), e qualquer outra exceção vira `erro_interno`
  (500), com o detalhe só no log. Com o Redis fora, a rota de pedidos responde
  `servico_indisponivel` (503).
- **Mensagem gravada, mas o Serviço de agentes não recebeu o pedido** (HLD 6.3): o BFF responde
  sucesso, com a mensagem gravada e um campo que diz que o agente não recebeu o pedido. A tela
  mostra a mensagem enviada e um aviso de erro do agente ao lado (`existe`, F1-08).
  O disparo desiste depois do `tempo limite do disparo ao Serviço de agentes`, e o BFF recusa o
  pedido na API do chat com o motivo `nao_recebido`. A recusa por `limite_de_pedidos` (429) segue o
  mesmo caminho, com o motivo `limite`, e o aviso ao lado da mensagem muda de texto. Qualquer
  resposta do Serviço de agentes que não seja 202 ou 429 conta como não recebido. Quando a recusa
  volta `pedido_encerrado`, o agente já tinha gravado a resposta (o disparo desistiu, mas o pedido
  chegou), e a tela não mostra o aviso; quando a recusa falha por outro motivo, o aviso aparece
  mesmo assim, e o pedido expira pela validade.
- **Falha ao gravar a resposta do agente (`existe`, F1-08).** O Serviço de agentes repete a gravação
  em falha de rede ou 5xx, até as `tentativas de gravar a resposta`, sem chamar o modelo de novo; um
  4xx não se repete. Repetir é seguro: a rota devolve a mensagem já gravada ("Pedido ao agente",
  "Resposta"). Esgotadas as tentativas, o pedido expira pela validade.
- **Parada do Serviço de agentes (`existe`, F1-08).** Os atendimentos em andamento terminam até o
  `prazo da parada do Serviço de agentes`; o que passa dele é cancelado e expira pela validade. O
  ambiente precisa dar ao processo mais que esse prazo antes de matá-lo.

### Logs

A regra do HLD vale para todos os projetos: logs estruturados, sem conteúdo de mensagens e sem
resultado de consultas (HLD, seção 8, "Observabilidade"). A biblioteca, os campos de correlação e
a lista completa do que nunca vai para o log estão a definir.

| Nível | Quando |
| --- | --- |
| info | Fim de cada requisição e de cada pedido a agente, com tempo de resposta e custo como campos |
| warn | Resposta barrada pelo lastro; limite de pedidos ou teto de custo atingido; tentativa de login bloqueada |
| error | Falha do modelo; tentativas do Worker esgotadas; exceção inesperada |

*Fim do pedido a agente (`existe`):* uma linha por pedido aceito, com os
campos `pedido_id`, `agente` (o id do catálogo), `desfecho` (`respondido`, `falhou`, `descartado`
quando a API do chat responde `pedido_encerrado` ou o mesmo id já está em atendimento, ou
`nao_gravado` quando a gravação falha por outro motivo ou o processo para no meio), `motivo` no `falhou` (`erro_modelo`, `tempo_esgotado`, `teto` ou `resposta_vazia`),
`duracao_ms` (do aceite ao fim da gravação) e `custo_usd`. Nunca o texto do pedido nem o da
resposta. O nível segue a tabela: `teto` em warn; `erro_modelo`, `tempo_esgotado` e `nao_gravado`
em error; o resto em info. O Serviço de agentes grava no stdout uma linha de JSON por registro, com
o `logging` da biblioteca padrão e os campos no `extra`. A exceção sai com o tipo e a pilha, sem a
mensagem, e os registros do ADK, do LiteLLM e dos clientes HTTP ficam mudos: eles gravam o texto do
pedido e o corpo do erro do provedor.

### Configuração

- Cada projeto tem um módulo de configuração só, que lê e valida as variáveis uma vez na subida.
  Nenhum outro arquivo lê `process.env` ou `os.environ`; as peças recebem a configuração já
  tipada.
- Faltou uma variável obrigatória: o processo falha na subida, com o nome da variável na
  mensagem, e nunca no primeiro uso. Assim, a conferência de saúde da PaaS barra a versão nova e
  mantém a anterior (HLD, seção 9).
- Cada projeto tem um `.env.example` gravado no repositório, com todas as variáveis e valores
  falsos; o `.env` real fica no `.gitignore`.
- A validação usa o Zod nos projetos TypeScript (no `ConfigModule.forRoot({ validate })` da API
  do chat e no módulo `server-only` de configuração do `web`); no projeto `agents`, o pydantic-settings,
  num `BaseSettings` lido no `lifespan` da app. A
  lista das variáveis fica em "Valores e configuração".

## 4. Dados

**Convenções** (tabelas nossas do Banco do chat e do Banco dos agentes; as tabelas de sessão do
ADK seguem o ADK):

- Nomes em `snake_case`, tabelas no plural (`messages`, `channel_members`); o TypeORM usa uma
  estratégia de nomes que converte os nomes do código.
- Id em UUID v7, gerado na aplicação ([ADR 0022](adr/0022-uuid-v7.md)).
- Datas em `timestamptz`, sempre em UTC, com `created_at` e `updated_at` em toda tabela. A
  conversão para o fuso de quem pediu acontece só na borda: na tela e no recorte "hoje" do agente.
- Exclusão física. A exceção é a mensagem: apagar zera o conteúdo e grava `deleted_at`, e a linha
  fica para mostrar "mensagem apagada" (HLD, seção 7).

O diagrama de entidades e relações está a definir. As unicidades e os contadores que as regras já
exigem estão em "Conceitos transversais de implementação", seção "Concorrência e idempotência".

| Banco | Entidade (HLD, seção 7) | Situação |
| --- | --- | --- |
| Chat | Pessoas (perfil, papel de administrador, permissão de dados). E-mail gravado sem espaços nas pontas e em minúsculas, com índice único. @usuário (`username`) obrigatório e único, gravado em minúsculas; cargo, telefone e status opcionais, lidos pela F1-03 e escritos pela F1-07. A busca ignora acentos e maiúsculas com a extensão `unaccent` do Postgres, que a migração cria. As contas que já existiam receberam o @usuário na migração, derivado da parte do e-mail antes do `@`, com sufixo numérico em colisão | existe |
| Chat | Sessões, no formato do `SessionStore` do `@nestjs/authentication` | existe |
| Chat | Tentativas de entrar (e-mail normalizado e IP, erros seguidos, fim da espera), do limite de tentativas (HLD 6.1) | existe |
| Chat | Conversas, numa tabela só com o tipo (canal público, canal privado ou direta), e participantes (só no canal privado e na conversa direta: o canal público não os grava). Nome do canal único sem diferenciar maiúsculas, valendo entre público e privado; um par de membros só tem uma conversa direta, pela chave `menorId:maiorId` | existe |
| Chat | Mensagens (texto, autor pessoa, conversa) | existe |
| Chat | Pessoas: `tipo` (`membro` ou `bot`, padrão `membro`). O bot é a linha de um agente do catálogo ([ADR 0026](adr/0026-conexao-do-agente-no-banco-do-chat.md)), com o id do agente no catálogo (único), nome, @usuário, descrição, `conectado` (padrão falso) e a marca "fora do catálogo"; não tem e-mail, senha nem sessão, e por isso e-mail e hash de senha aceitam vazio só no bot, restrição que o banco impõe. Fica de fora da busca de pessoas, do Perfil, da presença, do comando `contas`, dos contadores e das notificações. A unicidade do @usuário vale entre membros e bots | existe |
| Chat | Mensagens: autor bot (a linha do bot em pessoas) | existe |
| Chat | Mensagens: marca "dados de negócio" | a detalhar |
| Chat | Mensagens: edição, citação (só de mensagem da mesma conversa) e exclusão, que zera o texto e mantém a linha | existe |
| Chat | Menções: uma linha por (mensagem, pessoa mencionada), única na dupla, removida com a pessoa e quando a mensagem é apagada ou a menção sai na edição. É a fonte do contador de menções e da notificação da F1-06 | existe |
| Chat | Estado de leitura, por pessoa e conversa: posição de leitura (a última mensagem lida), contador de não lidas e contador de menções, nunca negativos. Regras em "Concorrência e idempotência" | existe |
| Chat | Notificações: uma linha por (pessoa, mensagem), única na dupla, com as marcas de menção e de conversa direta e o momento da leitura; sem o texto. Regras em "Concorrência e idempotência" | existe |
| Chat | Pessoas: emoji de status (opcional) e marca de ausente manual (F1-07) | existe |
| Chat | Tarefas | a detalhar |
| Chat | Pedidos aos agentes: o id é o identificador de pedido; mensagem, bot, quem pediu, conversa, estado, motivo da recusa, `created_at` e momento do fechamento. Um por (mensagem, bot). O motivo existe só no recusado, e o momento do fechamento fica vazio só no aberto, restrições que o banco impõe. Estados em "Pedido ao agente" | existe |
| Chat | Ações de bot: unicidade em (pedido, tipo), regra em "Concorrência e idempotência"; os tipos da F1-08 são resposta e aviso de desconexão. Cada ação aponta a mensagem que gravou, que a repetição devolve; o tipo é imposto pelo banco, e um tipo novo pede migração | existe |
| Chat | Perguntas pendentes | a detalhar |
| Chat | Referência ao PDF de uma mensagem | a detalhar |
| Agentes | Sessões do ADK | criadas pelo ADK |
| Negócio | Dados de vendas | dono: script de carga |

## 5. Interfaces

**Convenções**

- Prefixo `/v1` na API do chat e no Serviço de agentes; `/api`, sem versão, no BFF, porque o
  Frontend e o BFF são implantados juntos. Uma mudança que quebra entre serviços sai como nova
  versão do prefixo, em duas implantações.
- Navegador e BFF: a página lê pelos Server Components; as mutações são Server Actions
  ([ADR 0024](adr/0024-server-actions-nas-mutacoes.md)).
- Autenticação: o navegador fala com o BFF por cookie de sessão. O BFF repassa o cookie `sid`
  recebido, no cabeçalho `Cookie` de cada chamada à API do chat, e manda o IP do navegador em
  `X-Forwarded-For`; ao entrar e ao sair, devolve ao navegador o `Set-Cookie` da API. O BFF
  chama o Serviço de agentes com a credencial de serviço; os bots chamam a API do chat com a
  credencial de bot e o identificador de pedido (forma em "Segurança").
- Campos do JSON em `snake_case`, nas três APIs.
- Paginação do histórico: por âncora, e não por deslocamento, para mensagem nova não deslocar a
  página. `antes` recebe o id de uma mensagem da própria conversa; a resposta traz as mensagens em
  ordem cronológica e `tem_mais`. Sem `antes`, devolve as mais recentes. Âncora que não é UUID ou
  que não é da conversa: `dados_invalidos` (400). O tamanho é o `tamanho da página do histórico`.
  A paginação das outras listas continua a definir.
- Erros: "Conceitos transversais de implementação", seção "Erros".
- Eventos do WebSocket: schemas Zod e tipos em `packages/chat-events/`, consumidos por `chat-api` e
  `web`. O WebSocket é Socket.IO só com o transporte WebSocket; o handshake usa o cookie `sid` e
  confere a origem contra `WEB_ORIGIN`. A recusa usa `sessao_invalida` ou `origem_invalida`.
- Eventos da F1-04, todos publicados depois do commit (ADR 0025), um por
  pessoa: `mensagem_criada`, para cada participante, o autor inclusive, com a conversa, a
  mensagem e as contagens da pessoa naquela conversa; `contagem_atualizada`, só para quem leu,
  com as contagens novas; `digitando`, com a conversa e quem digita, para os outros
  participantes. O `digitando` é só ao vivo: não entra nos eventos de reconexão do Redis, porque
  repor um "digitando" velho seria mentira, e a publicação ganha uma variante sem guarda.
- Mensagem do cliente ao servidor, `digitando`, com a conversa, validada pelo schema do pacote. O
  gateway só a repassa a quem se registrou por tipo; o módulo de conversas confere a participação
  (sem ela, ignora sem resposta), descarta a repetida da mesma pessoa e conversa em menos do
  `intervalo mínimo entre "digitando"`, não repassa em conversa com mais membros que o
  `limite de membros para o "digitando"` (no canal público, todos os membros do workspace) e
  nunca o repassa a quem digita.
- Formato da mensagem (F1-05, situação `existe`): um schema só no pacote `chat-events`, igual no
  envio, no histórico e nos eventos. `mencoes` traz só as pessoas de fato mencionadas, para o
  cliente destacar só as reais; o trecho de `citacao` tem até `tamanho do trecho da citação`
  caracteres e é montado na leitura, a partir do texto atual da citada; mensagem apagada traz texto
  vazio e nenhuma menção. O envio aceita `citacao_id`, de mensagem da mesma conversa e não
  apagada; do contrário, `dados_invalidos` (400). O `autor` leva a marca `bot` (F1-08), opcional
  para repor eventos antigos sem erro, e `mencoes` traz também os bots mencionados, com a mesma
  marca. A API só escreve a marca quando ela é verdadeira: ausente quer dizer pessoa. A marca vale
  também no `autor` da citação, quando a mensagem citada é do bot.

**Índice das rotas**

O índice por domínio (BFF; API do chat, para o BFF e para os bots; Serviço de agentes) e a lista
de eventos do WebSocket estão a definir. O que já está decidido:

| Método e caminho | Situação | Comportamento |
| --- | --- | --- |
| Envio de mensagem no BFF: Server Action `sendMessageAction`, em `apps/web/src/app/actions/conversations.ts` | existe | Mensagem gravada e agente sem receber o pedido: "Conceitos transversais de implementação", seção "Erros". Para cada item de `pedidos` da resposta da API, chama `POST /v1/pedidos` no Serviço de agentes, todos em paralelo, com o texto da mensagem, o membro da sessão (id, nome e as duas permissões) e o fuso que o campo de mensagem manda (nome IANA do navegador; ausente ou inválido, o `fuso padrão do pedido`); na recusa, `POST /v1/pedidos/:id/recusa`; devolve à tela os pedidos recusados, com o agente e o motivo, e os `agentes_desconectados`. Sem o membro da sessão, os pedidos são recusados como `nao_recebido` |
| `POST /v1/conversas/:id/mensagens` (API do chat) | existe | A resposta é a mensagem, com `pedidos` (cada pedido criado: `id`, o identificador de pedido, e `agente`, com o id da linha do bot, nome, @usuário e `catalogo_id`, o id do agente no catálogo, que o BFF manda ao Serviço de agentes) e `agentes_desconectados` (id, nome e @usuário de cada bot desconectado mencionado), as duas na ordem do texto e sem repetição (o bot desconectado durante o próprio envio vai para o fim da segunda). O reenvio com o mesmo identificador de envio não cria pedido: devolve em `pedidos` só os da mensagem ainda abertos e dentro da validade, para o BFF disparar o que se perdeu com a resposta do primeiro envio, e `agentes_desconectados` vazio. Se o primeiro disparo chegou e o atendimento está em andamento, o Serviço de agentes descarta o repetido. Regras em "Concorrência e idempotência" e em "Pedido ao agente" |
| `GET /v1/conversas/:id` (API do chat) | existe | Traz também `agentes_respondendo` (os bots com pedido aberto na conversa), para quem abre a conversa ou reconecta no meio do atendimento. Sempre presente, vazia quando ninguém responde: um item por pedido aberto e dentro da validade, com `pedido_id` e o agente (id da linha do bot, nome e @usuário), do pedido mais antigo ao mais novo. Antes de ler, a consulta grava como expirados os pedidos vencidos da conversa e publica o `agente_respondendo` falso deles |
| `GET /v1/conversas/:id/mencionaveis` (API do chat) | existe | Inclui também os bots conectados em toda conversa, inclusive canal privado e conversa direta, sem os fora do catálogo, na mesma ordem por nome, com a mesma busca e o mesmo limite, contados junto com as pessoas; a lista fica em `pessoas`, e cada item tem `tipo` (`pessoa` ou `agente`) e `cargo` (o da pessoa, ou nulo; sempre nulo no agente) |
| `GET /v1/agentes` (API do chat) | existe | Com sessão, para todo membro: os agentes do catálogo (id, nome, @usuário, descrição e `conectado`), sem os fora do catálogo, e `administradores` (id, nome, @usuário, cargo e presença), as duas listas ordenadas por nome. O id do agente é o da linha do bot, o mesmo do `autor` e das `mencoes`, e não o id do catálogo. É a única leitura que expõe quem administra; o Perfil continua sem o papel |
| `PUT /v1/agentes/:id/conexao` (API do chat) | existe | `{conectado}`, só para administrador, conferido pela sessão a cada requisição (o papel retirado vale na hora). Responde 200 com o agente, como no `GET /v1/agentes`, também quando o estado já era aquele. O papel é conferido antes do agente, para quem não administra não sondar ids. Regras em "Agentes e conexão"; desconectar cancela os pedidos abertos do bot e grava os avisos na mesma transação. Erros: `somente_administrador` (403), `agente_inexistente` (404, inclusive fora do catálogo e id que não é UUID), `dados_invalidos` (400) |
| `GET /api/agentes` (BFF) | existe | Repassa `GET /v1/agentes` para o SWR do navegador |
| `PUT /v1/bot/catalogo` (API do chat) | existe | Guard de bot. Recebe o catálogo inteiro, até `agentes por catálogo` (id do agente e @usuário no `formato do @usuário`, nome nos `limites do Perfil`, descrição no `tamanho da descrição do agente`), faz o upsert das linhas de bot e responde 204. Regras em "Agentes e conexão"; o bot que sai do catálogo é desconectado como na rota de conexão, com o cancelamento e os avisos na transação do registro. Erros: `credencial_invalida` (401), `dados_invalidos` (400, inclusive id ou @usuário fora do formato, repetido no catálogo, ou com o @usuário de um membro ou de um bot de outro agente) |
| `POST /v1/bot/pedidos/:id/resposta` (API do chat) | existe | Guard de bot. `{texto, desfecho}`, com `desfecho` `respondido` ou `falhou` e texto aparado, de 1 a `tamanho da mensagem` caracteres. Grava a mensagem do bot na conversa do pedido, citando a mensagem do pedido, fecha o pedido no estado do desfecho e responde 201 com a mensagem; publica `mensagem_criada` depois do commit. Repetir devolve 201 com a mensagem já gravada, mesmo com o pedido já fechado por ela, e sem publicar de novo; a repetição é conferida antes do estado. Regras em "Pedido ao agente". Erros: `credencial_invalida` (401), `pedido_inexistente` (404, inclusive id que não é UUID), `pedido_encerrado` (409, fechado por outra transição ou vencido, que a consulta grava como expirado), `dados_invalidos` (400) |
| `POST /v1/pedidos/:id/recusa` (API do chat) | existe | Com a sessão de quem pediu. `{motivo}`, `nao_recebido` ou `limite`; fecha o pedido como recusado e responde 204. Pedido de outra pessoa, inexistente ou id que não é UUID: `pedido_inexistente` (404); fechado ou vencido (que a consulta grava como expirado): `pedido_encerrado` (409); corpo fora do schema: `dados_invalidos` (400) |
| `POST /v1/pedidos` (Serviço de agentes) | existe | Credencial de serviço. Recebe o identificador, o agente (o id do catálogo), o texto do pedido, quem pediu (id, nome e as permissões de administrador e de dados) e o fuso (nome IANA). A ordem das conferências é credencial, corpo, agente e limite, para o pedido recusado antes do limite não contar nele. Aceito, responde 202 sem corpo e atende em segundo plano; acima do limite, `limite_de_pedidos` (429, com `details.segundos_restantes`), sem chamar o modelo. Erros: `credencial_invalida` (401), `dados_invalidos` (400, inclusive fuso desconhecido), `agente_inexistente` (404, fora do catálogo), `limite_de_pedidos` (429), `servico_indisponivel` (503, Redis fora) |
| Evento `agente_atualizado` (WebSocket) | existe | Depois do commit da conexão ou da desconexão, inclusive a do bot conectado que sai do catálogo, para todos os membros, com o agente (id, nome, @usuário) e `conectado`. Entra nos eventos de reconexão |
| Evento `agente_respondendo` (WebSocket) | existe | Para os participantes da conversa, com a conversa, o agente e `respondendo`: verdadeiro quando o pedido abre, falso quando fecha, em qualquer estado. Só ao vivo, como o `digitando`, porque repor um "respondendo" velho seria mentira; a leitura da conversa traz `agentes_respondendo`. O `limite de membros para o "digitando"` não vale para ele. A carga traz também `pedido_id`, e o agente vai com id, nome e @usuário, como em `agentes_respondendo`, para o cliente acompanhar cada pedido; quem pediu também recebe, em todas as abas; sai depois do commit da transição, um por participante e pedido |
| `POST /v1/sessoes` (API do chat) | existe | Entrar: "Sessão e login". Erros: `credenciais_invalidas` (401), `tentativas_demais` (429, com `details.segundos_restantes`), `dados_invalidos` (400) |
| `DELETE /v1/sessoes/atual` (API do chat) | existe | Sair: apaga a sessão do cookie e devolve o `Set-Cookie` que o expira |
| `GET /v1/eu` (API do chat) | existe | O membro da sessão. Sem sessão válida: `sessao_invalida` (401), código de toda rota com sessão |
| `PUT /v1/eu/senha` (API do chat) | existe | Trocar a senha: "Sessão e login". Erros: `senha_atual_incorreta` (422), `senha_fraca` (422, com `details.regras_faltando`) |
| `GET /v1/conversas` (API do chat) | existe | As conversas do membro, separadas por tipo (`canais_publicos`, `canais_privados`, `diretas`), em ordem alfabética sem diferenciar maiúsculas; na conversa direta, o nome é o da outra pessoa |
| `POST /v1/conversas/canais` (API do chat) | existe | Cria canal (nome aparado, de 1 a `tamanho do nome do canal`; `tipo` `publico` ou `privado`). O canal privado começa com o criador como participante. Erros: `nome_canal_em_uso` (409), `dados_invalidos` (400) |
| `POST /v1/conversas/diretas` (API do chat) | existe | Abre a conversa direta com um membro ou devolve a que já existe (200 nos dois casos). Erros: `conversa_direta_consigo_mesmo` (422), `nao_encontrado` (404) |
| `GET /v1/conversas/:id` (API do chat) | existe | A conversa; o canal privado traz `participantes`. Id que não é UUID, que não existe, ou de canal privado ou conversa direta de que a pessoa não participa: `conversa_inexistente` (404), igual nos três casos ("Segurança") |
| `POST /v1/conversas/:id/participantes` (API do chat) | existe | Convida membros (`membros_ids`) para canal privado; quem já participa fica como está. Erros: `conversa_nao_aceita_convite` (422, canal público e conversa direta), `dados_invalidos` (400, inclusive membro que não existe), `conversa_inexistente` (404) |
| `GET` e `POST /v1/conversas/:id/mensagens` (API do chat) | existe | Lê as `mensagens devolvidas por leitura` mais recentes, em ordem cronológica; envia (texto aparado, até `tamanho da mensagem`). Erros: `conversa_inexistente` (404), `dados_invalidos` (400) |
| `GET /v1/membros` (API do chat) | existe | Os membros do workspace, só `id` e `nome` (o perfil é da F1-03) |
| Evento `mensagem_criada` (WebSocket) | existe | Publicado depois do commit da mensagem, para quem vê a conversa ("Segurança"); leva o id da conversa e a mensagem completa |
| Evento `conversa_visivel` (WebSocket) | existe | Publicado quando a pessoa passa a ver uma conversa: canal público novo (todos os membros), canal privado novo (o criador), conversa direta nova (os dois) e convite (só quem foi convidado de fato). Leva só o id da conversa; o `web` relê a lateral |
| `GET /v1/pessoas` (API do chat) | existe | Busca de pessoas, com sessão. A busca (`busca`) casa com parte do nome ou do @usuário, sem diferenciar maiúsculas e acentos; um `@` inicial é ignorado. Não devolve quem busca. Ordena por nome e devolve no máximo `resultados da busca de pessoas`. Com a busca vazia, devolve os primeiros membros nessa ordem. Cada item traz id, nome, @usuário, emoji de status e presença |
| `GET /v1/pessoas/:id` (API do chat) | existe | Perfil de qualquer membro, com sessão: id, nome, @usuário, cargo, telefone, emoji e mensagem de status e presença. Nunca devolve e-mail, papel de administrador nem permissão de dados. Id que não existe ou que não é um UUID: `pessoa_inexistente` (404) |
| `GET /v1/conversas/:id/mensagens` (API do chat) | existe | Ganha `antes` e `tem_mais` (convenção de paginação, acima) |
| `POST /v1/conversas/:id/leitura` (API do chat) | existe | Registra a leitura até uma mensagem da conversa, com sessão e pelo serviço de participação; devolve as contagens da conversa. Regras em "Concorrência e idempotência". Erros: `conversa_inexistente` (404), `dados_invalidos` (400, para mensagem de outra conversa) |
| `GET /v1/conversas` (API do chat) | existe | Passa a trazer `nao_lidas` e `mencoes` em cada conversa |
| `GET /api/conversas/:id/mensagens` (BFF) | existe | Repassa a página do histórico ao navegador, que a pede ao rolar até o começo ou por botão |
| `PATCH /v1/conversas/:id/mensagens/:mensagemId` (API do chat) | existe | Edita o texto (aparado, de 1 a `tamanho da mensagem`), só o autor e dentro do `prazo para editar e apagar`. Regras em "Concorrência e idempotência". Erros: `mensagem_inexistente` (404), `mensagem_de_outra_pessoa` (403), `prazo_encerrado` (422, com `details.prazo_segundos`), `mensagem_apagada` (422), `dados_invalidos` (400), `conversa_inexistente` (404) |
| `DELETE /v1/conversas/:id/mensagens/:mensagemId` (API do chat) | existe | Apaga a mensagem, só o autor e no mesmo prazo; repetir é sucesso sem efeito. Mesmos erros, menos `mensagem_apagada` e `dados_invalidos` |
| `GET /v1/conversas/:id/mencionaveis` (API do chat) | existe | Os participantes da conversa, menos quem pede, para a lista de `@`: id, nome e @usuário, ordenados por nome, até `resultados da busca de pessoas`, com a busca (`busca`) da F1-03. Pelo serviço de participação: conversa alheia é `conversa_inexistente` |
| `GET /api/conversas/:id/mencionaveis` (BFF) | existe | Repassa a lista de `@` para o SWR do navegador |
| Eventos `mensagem_editada` e `mensagem_apagada` (WebSocket) | existe | Depois do commit, um por participante: a mensagem completa, ou o id da mensagem e a conversa. Entram nos eventos de reconexão do Redis; `contagem_atualizada` sai só para quem teve contador alterado |
| `GET /v1/notificacoes` (API do chat) | existe | As notificações de quem pede, por aba (`todas`, `mencoes`, `diretas`), da mais recente à mais antiga, por âncora (`antes`, `tem_mais`), até `tamanho da página de Atividade` |
| `GET /v1/notificacoes/nao-lidas` (API do chat) | existe | As não lidas de quem pede, no total e por aba |
| `POST /v1/notificacoes/:id/leitura` e `POST /v1/notificacoes/leitura` (API do chat) | existe | Marca uma, ou todas até a mais recente informada; repetir é sucesso sem efeito. Notificação alheia ou inexistente: `notificacao_inexistente` (404) |
| Eventos `notificacao_criada`, `notificacao_atualizada`, `notificacao_removida` e `notificacoes_lidas` (WebSocket) | existe | Depois do commit, para o dono, com as não lidas no total e por aba; entram nos eventos de reconexão |
| `PUT /v1/eu/perfil` e `PUT /v1/eu/presenca` (API do chat) | existe | Edita o próprio Perfil (`dados_invalidos`, 400) e liga ou desliga a ausência manual |
| Eventos `perfil_atualizado` e `presenca_alterada` (WebSocket) | existe | Para todos os membros. O de Perfil entra nos eventos de reconexão; o de presença é só ao vivo e só sai quando o valor muda, porque repor presença velha seria mentira |

## 6. Estados e regras

As subseções de pergunta pendente, mensagem e consulta a dados de negócio, e a resposta a uma
pergunta (pedido novo ou continuação), estão a definir. As regras já decididas ficam abaixo.

### 6.1 Tarefa

Dois estados: aberta e concluída (HLD 6.6).

- Só o responsável conclui e reabre a tarefa. Outra pessoa, inclusive quem delegou, recebe um
  erro do catálogo.
- Ao concluir ou reabrir, quem delegou é avisado (HLD 6.6).
- Concluir uma tarefa já concluída, ou reabrir uma aberta: a definir.

### 6.2 Sessão e login

Regras do [PRD da F1-01](f1-01-entrar/prd.md).
Os números estão em "Valores e configuração".

- **Entrar.** E-mail sem diferença entre maiúsculas e minúsculas. E-mail inexistente e senha
  errada recebem a mesma resposta, para não revelar quem tem conta.
- **Limite de tentativas.** Conta por e-mail normalizado e IP (chave em "Segurança"), inclusive
  para e-mail inexistente. Depois de `tentativas de login e janela` erradas seguidas, a entrada
  fica recusada durante a espera, inclusive com a senha certa, e a resposta diz quanto tempo falta.
  Um acerto zera o contador. A espera termina sozinha; não há bloqueio permanente da conta.
- **Validade.** A sessão vence depois da `duração da sessão` sem uso; cada requisição ou conexão
  autenticada renova o prazo. Não há teto absoluto: o `absoluteTtl` do pacote fica no máximo.
- **Sair.** Apaga a sessão no Banco do chat (HLD 6.1). As outras sessões da pessoa continuam.
- **Conexão em tempo real.** O handshake autentica pelo cookie e, como toda conexão autenticada,
  renova o prazo. A cada `intervalo de conferência das sessões`, uma consulta só confere as
  sessões de todas as conexões abertas e fecha as que não valem mais (sair, vencimento, encerrar
  sessões, redefinir ou trocar a senha). A conferência não renova a sessão. A consulta periódica
  existe porque o comando `contas` roda em outro processo e não alcança as conexões. As outras
  conexões da mesma pessoa, de outras sessões, continuam abertas.
- **Trocar a senha.** Exige a senha atual; com ela errada, nada muda. A nova senha cumpre a
  `regra da senha`, e a recusa lista as regras que faltaram. Depois da troca, a sessão atual
  continua e as outras sessões da pessoa são apagadas.
- **Operação.** O comando `contas` da API do chat cria a conta (e-mail, @usuário e nome), redefine a
  senha, encerra as sessões, troca o @usuário, dá e tira o papel de administrador e a permissão de dados. Criar e redefinir
  geram uma senha aleatória que cumpre a `regra da senha` e a mostram uma vez só; não há troca
  obrigatória no primeiro acesso. Encerrar as sessões, ou redefinir a senha, apaga todas as
  sessões da pessoa.
  `criar` e `definir-usuario` recusam @usuário em uso ou fora do formato (`formato do @usuário`), com
  mensagem clara. Trocar o @usuário não encerra as sessões da conta; só a operação o troca.

### 6.3 Presença

Situação `existe`. Disponível (online) quando a pessoa tem conexão em tempo real aberta,
ou fechada há menos que a `espera para ficar ausente`, e não se marcou como ausente; nos demais
casos, ausente. A marca manual é gravada, vale em todos os navegadores e só ela a desfaz. O resto é
calculado em memória pela API, que roda numa instância só (HLD, seção 6.2): ao reiniciar, quem
reconecta volta a disponível. Não há detecção de inatividade.

### 6.4 Agentes e conexão

Situação `existe` (F1-08). O catálogo mora no código do Serviço de agentes, e o estado de
conexão, na linha do bot ([ADR 0026](adr/0026-conexao-do-agente-no-banco-do-chat.md)).

- **Registro do catálogo.** A cada subida, o Serviço de agentes manda o catálogo inteiro. Agente
  novo vira linha de bot desconectada; agente que já existe tem nome, @usuário e descrição
  atualizados, sem mudar a conexão. Bot que não veio no catálogo ganha a marca "fora do catálogo":
  sai da lista de agentes, não pode ser conectado e, se estava conectado, é desconectado como
  abaixo. Se ele volta ao catálogo, perde a marca e continua desconectado. Registrar o mesmo
  catálogo de novo não muda nada nem publica.
- **Conectar.** Só administrador. O bot passa a conectado e sai `agente_atualizado` para todos.
  Conectar um bot já conectado é sucesso sem evento.
- **Desconectar.** Só administrador, e o mesmo efeito vale para o bot que sai do catálogo. Numa
  transação só: o bot passa a desconectado; os pedidos abertos dele passam a cancelado; em cada
  conversa com pedido aberto, o próprio bot grava uma mensagem que cita o pedido e diz que foi
  desconectado e não vai responder (ação de bot do tipo aviso de desconexão). Depois do commit
  saem `agente_atualizado`, as mensagens e o `agente_respondendo` falso. Desconectar um bot já
  desconectado é sucesso sem evento. As mensagens antigas do bot ficam. A trava da linha do bot vem
  primeiro (o `UPDATE` da conexão ou, no catálogo, a leitura com trava) e faz um envio concorrente
  esperar ("Concorrência e idempotência", "Ordem das travas dos bots"). Os pedidos abertos e vencidos do bot são
  gravados expirados, sem aviso, e publicam só o `agente_respondendo` falso; os abertos dentro da
  validade passam a cancelado, e cada um ganha um aviso: dois pedidos na mesma conversa geram
  dois avisos, cada um citando a mensagem do seu pedido. O aviso diz "O <nome do bot> foi
  desconectado e não vai responder a este pedido.", soma não lidas como a resposta ("Pedido ao
  agente", "Resposta"), sem menção nem notificação, e é gravado em ordem de conversa e de pedido.
  O pedido que a resposta do bot já fechou não ganha aviso; a resposta que chega depois do
  cancelamento recebe `pedido_encerrado`. No bot que sai do catálogo, tudo isso roda na transação
  do registro. Os eventos saem nesta ordem: `agente_atualizado`, as mensagens e o falso.

### 6.5 Pedido ao agente

Situação `existe` (F1-08), para o pedido comum de uma rodada. A continuação depois de uma
pergunta pendente está a definir (F1-12).

**Estados do pedido ao agente**

```mermaid
stateDiagram-v2
  [*] --> aberto: mensagem menciona um bot conectado
  aberto --> respondido: bot grava a resposta (desfecho respondido)
  aberto --> falhou: bot grava "não consegui" (desfecho falhou)
  aberto --> recusado: BFF recusa (motivo nao_recebido ou limite)
  aberto --> cancelado: o bot é desconectado
  aberto --> expirado: consulta depois da validade
  respondido --> [*]: fechado
  falhou --> [*]: fechado
  recusado --> [*]: fechado
  cancelado --> [*]: fechado
  expirado --> [*]: fechado
```

Legenda: só o estado aberto aceita transição; os outros cinco são finais.

- **Abertura.** Na transação da mensagem, um pedido por bot conectado mencionado ("Concorrência e
  idempotência"). Sai `agente_respondendo` verdadeiro para os participantes depois do commit.
- **Validade.** O pedido aberto há mais que a `validade do identificador de pedido` conta como
  expirado. Não há rotina: a expiração é gravada quando alguém consulta o pedido (ação de bot,
  recusa, leitura de `agentes_respondendo`) e conta como fechamento. A conta usa o relógio da API
  do chat (o `Clock` injetável, que os testes adiantam), contra o `created_at` do pedido, que é o
  da mensagem. O vencido continua sendo de quem pediu: a recusa de um pedido vencido grava
  expirado e responde `pedido_encerrado`, e não `pedido_inexistente`.
- **Fechamento.** Toda transição sai de aberto por `UPDATE` condicional, e só a primeira vale; a
  ação que chega depois recebe `pedido_encerrado` e não grava nada. Cada fechamento publica
  `agente_respondendo` falso. A expiração também, seja
  qual for a consulta que a grava (recusa, resposta do bot ou leitura de `agentes_respondendo`),
  mesmo quando a consulta responde `pedido_encerrado`; sai depois do commit, e a falha de
  publicação não desfaz a transição.
- **Resposta.** Uma só por pedido. A mensagem do bot cita a mensagem do pedido, fica na conversa
  dele e soma não lidas para os participantes (no canal público, todos os membros; quem pediu
  também), sem menção nem notificação, inclusive na conversa direta. Numa transação só, a linha do pedido é travada; se já existe a ação de bot do tipo
  resposta, a rota devolve a mensagem dela; senão, o pedido sai de aberto pelo `UPDATE`
  condicional, e a mensagem, a ação e os contadores são gravados. Duas respostas ao mesmo tempo
  gravam uma mensagem. Depois do commit sai a mensagem e só então o `agente_respondendo` falso, para
  a tela já ter a resposta quando o indicador some. A mensagem do bot nasce, como a das pessoas, na hora real do servidor (`new Date()`), e cita a mensagem do
  pedido mesmo que ela tenha sido apagada (a citação mostra "apagada"). Ninguém a edita nem apaga:
  só o autor pode, e o bot não tem sessão.
- **Quem pediu e qual agente** vêm do pedido, e não do bot que chama ("Segurança").

### 6.6 Limite de pedidos e teto de custo

Situação `existe` (F1-08). Os números estão em "Valores e configuração".

- **Limite.** Conferido na hora, na rota de pedidos do Serviço de agentes, antes de qualquer
  chamada ao modelo (integração "Contadores"). Acima do `limite de pedidos por pessoa`, a rota
  responde `limite_de_pedidos` com os segundos até a virada da janela, e quem pediu vê o erro ao
  lado da mensagem. Com o Redis fora, a rota responde `servico_indisponivel`, e o BFF recusa o
  pedido com o motivo `nao_recebido`.
- **Teto de custo.** No pedido comum, uma chamada ao modelo, com o teto de tokens de saída do
  `teto de custo por pedido`. Se o custo informado pelo LiteLLM passa do teto, a resposta é
  descartada, o agente grava "não consegui atender" (desfecho falhou) e o log registra o teto
  atingido. Modelo sem preço conhecido conta como teto atingido (integração "Provedor do modelo").

## 7. Processos de segundo plano

| Tarefa | Disparo | O que faz | Na falha | Situação |
| --- | --- | --- | --- | --- |
| Relatório em PDF (Worker) | Pedido na fila (HLD 6.5) | HLD 6.5 | Nova tentativa até `tentativas do Worker`; esgotadas, grava "não consegui" (HLD 6.5) | a detalhar |
| Registro do catálogo (Serviço de agentes) | Subida do processo | `PUT /v1/bot/catalogo` ("Agentes e conexão") | Tenta de novo com espera crescente ("Valores e configuração"); até registrar, a conferência de saúde não dá o serviço como pronto. Uma recusa 4xx (credencial ou catálogo errados) sai em error e também tenta de novo | existe |
| Atendimento do pedido comum (Serviço de agentes) | Pedido aceito pela rota de pedidos | Roda o agente com o texto do pedido e grava a resposta pela rota de bot | Erro ou tempo esgotado do modelo e teto de custo atingido gravam "não consegui" (desfecho falhou); `pedido_encerrado` descarta a resposta e vai para o log. Os atendimentos em andamento são cancelados quando o processo para, e o pedido aberto expira pela validade | existe |

Pedidos expirados não têm rotina: expiram na consulta ("Pedido ao agente"). Sessões vencidas não têm rotina: cada sessão nova apaga as vencidas, e uma tentativa de entrar
vencida é sobrescrita na próxima tentativa com a mesma chave. A idempotência da tarefa (chave no
S3 e entrega única) e outras rotinas (retenção dos PDFs, perguntas pendentes vencidas) estão a
definir.

## 8. Cliente

**Telas**

| Rota | Acesso | Lê | Ações | Situação |
| --- | --- | --- | --- | --- |
| `/entrar` | Público | — | Entrar com e-mail e senha | existe |
| `/` (casca: Rail, lateral com as conversas e menu do usuário) | Sessão | O membro da sessão e a lista de conversas | Abrir conversa; criar canal; abrir conversa direta; editar o próprio Perfil e trocar a própria senha, em diálogos; definir-se como ausente ou voltar ao automático; escolher o tema; sair | existe |
| `/conversas/[id]` | Sessão | A conversa e as `mensagens devolvidas por leitura` mais recentes | Enviar mensagem, mencionando; citar, copiar texto, editar e apagar; ver os participantes e convidar, no canal privado | existe |
| A definir | Sessão | Histórico da conversa | "digitando"; botões de resposta pronta | a detalhar |
| A definir (lateral) | Sessão | Contadores de não lidas e de menções, na lateral (selo de `99+` acima de 99; sem selo em zero; menções somadas pela F1-05) | — | existe |
| `/atividade` | Sessão | Notificações, nas abas Todas, Menções, Mensagens diretas e Tarefas, com as não lidas de cada uma | Abrir a mensagem; marcar tudo como lido; concluir e reabrir tarefa (F1-10) | existe |
| `/pessoas/[id]` | Sessão | Perfil de qualquer membro, pelo id e não pelo @usuário, para o link não quebrar se a operação trocar o @usuário | Abrir conversa direta, menos no próprio Perfil. O próprio Perfil se edita, e a presença se muda, pelo menu do usuário | existe |
| Diálogo na lateral, aberto pela seção "Conversas diretas" | Sessão | Busca de pessoas, por `GET /api/pessoas` no BFF, com SWR | Abrir conversa direta ou o Perfil; substitui o seletor de membros da F1-02 | existe |
| Seção "Agentes" da lateral e diálogo "Agentes", aberto por ela | Sessão; conectar e desconectar só para administrador | Os agentes conectados, na lateral; no diálogo, `GET /api/agentes` com SWR, com os administradores | Conectar e desconectar, por Server Action, com o diálogo "Desconectar agente" antes de desconectar; quem não administra só vê. A ação da lateral muda com o papel e o estado (design system, "SidebarAction (Agentes)") | existe |
| `/conversas/[id]`: agentes na conversa | Sessão | `agentes_respondendo` da conversa e o evento `agente_respondendo` | Agente na lista de `@`, com o avatar e a marca de agente; mensagem do bot com citar e copiar, sem editar nem apagar; "Assistente está digitando…" no lugar do "digitando"; erros ao lado da mensagem para quem enviou (não recebeu, limite de pedidos, agente desconectado) | existe |

**Leituras e tempo real.** A página carrega pelos Server Components. No cliente, o SWR guarda as
leituras que o tempo real altera (mensagens, não lidas, notificações), e cada evento do WebSocket
atualiza esse cache direto, sem nova requisição. A lista de conversas da lateral, com as contagens, fica no SWR.
O painel da conversa aberta guarda as mensagens em estado do próprio componente: junta a leitura do servidor, as
páginas anteriores do histórico, a mensagem que a pessoa enviou e o evento `mensagem_criada` sem repetir (pelo
identificador), e o `conversa_visivel` faz o `web` reler a lateral.

- **Mensagens.** `mensagem_criada` acrescenta ao fim da conversa carregada, ignorando um id já
  presente (a resposta do envio e a reposição podem trazer a mesma), e grava as contagens na lista.
  Para uma conversa não carregada, só a lista muda. Se a rolagem estava no fim, segue no fim; no
  meio, não se move e a tela mostra "Novas mensagens". O histórico anterior carrega por página
  quando a rolagem chega ao começo e também por botão, e para em `tem_mais` falso.
- **Leitura.** Só a aba visível, com a conversa aberta e a rolagem no fim, registra a leitura da
  última mensagem carregada, depois de uma espera curta para juntar mensagens seguidas. A conversa
  nessas condições não mostra selo novo.
- **"Digitando".** O campo manda `digitando` ao digitar, no máximo uma vez a cada `intervalo de envio
  do "digitando"` e só com texto. O aviso, "@usuário está digitando" ou "Há N pessoas digitando...",
  some em `tempo para o "digitando" sumir` sem novo evento ou quando chega a mensagem do autor, e
  nunca mostra a própria pessoa.
- **Mensagem editada ou apagada.** `mensagem_editada` e `mensagem_apagada` substituem a mensagem no
  cache pelo id, se a conversa está carregada, e não fazem nada se não está; repetidas, não mudam
  nada. Quando uma mensagem é apagada, as citações a ela nas mensagens carregadas passam a
  `apagada`. Não há ação otimista: a tela espera a resposta e o evento.
- **Menção, citação e ações (F1-05).** `@` no começo do texto ou depois de espaço abre a lista de
  participantes (padrão `combobox`, por teclado e mouse); enquanto a busca do que foi digitado não
  volta, a lista mostra da resposta anterior só quem ainda casa, para um Enter rápido não mencionar
  outra pessoa. A mensagem destaca só as menções que vêm em `mencoes`, e a que menciona quem lê é
  destacada na linha inteira (design system, "MessageItem"). **Citar** mostra o trecho sobre o
  campo, com cancelar. O menu de ações (Citar, Copiar texto e, para o autor dentro do prazo, Editar
  e Apagar) abre por mouse, foco e teclado; o prazo só esconde a ação, e quem recusa é a API.
  Editar é no lugar (Enter confirma, Esc cancela), Apagar pede confirmação, e Copiar texto avisa o
  sucesso ou a falha por região `aria-live` educada. Ao sair da edição ou fechar a confirmação de
  apagar, o foco fica na mensagem, para o teclado seguir dali.

**Sessão no cliente.**

- O proxy do Next (`src/proxy.ts`, o antigo middleware) confere só se o cookie de sessão existe;
  sem ele, manda para "Entrar". A validação de verdade é da API do chat.
- Ao mandar para "Entrar", guarda o caminho pedido na URL (`/entrar?para=/caminho`) e volta a ele
  depois de entrar. Só vale um caminho que começa com uma `/` e não com `//` nem `/\`; qualquer
  outro destino vai para a tela principal.
- Qualquer 401 vindo do BFF manda para "Entrar". Com `sessao_invalida`, o BFF também apaga o
  cookie: sem isso, o proxy veria o cookie velho e o navegador ficaria indo e voltando entre a
  tela principal e "Entrar".
- "Entrar" aberta com sessão válida (conferida na API, não no proxy) manda para a tela principal.
- Com a API do chat fora do ar ou respondendo 5xx, a página logada mostra a porta "Erro de
  sessão", com "Tentar de novo", em vez de mandar para "Entrar": uma queda da API não tira
  ninguém da sessão.
- Um 401 no WebSocket fecha a conexão e manda para "Entrar". Na prática, o cliente deixa de
  reconectar e recarrega a página atual: o servidor do `web` revalida a sessão, o BFF apaga o
  cookie e o proxy leva a "Entrar", sem o laço descrito acima.
- **Conexão em tempo real.** Um módulo do cliente, sem tela, na casca da área logada, abre uma
  conexão por aba, com `withCredentials`, em `NEXT_PUBLIC_CHAT_WS_URL`. Guarda o último evento
  confirmado, manda-o a cada reconexão e entrega os eventos por tipo a quem se inscreveu; ignora o
  que já viu. No `perdido`, recarrega a página atual pelo histórico, sem erro técnico na tela. A
  fábrica do socket é injetável, para o teste usar um socket falso. Expõe também o estado da
  conexão, que a casca mostra como "conectado" ou "reconectando", sem
  "reconectando" na primeira conexão da página, anunciado por região `aria-live` educada.

- **Perfil, presença e tema.** O diálogo "Editar perfil" abre pelo menu do usuário. O
  `perfil_atualizado` aplica nome e emoji, num armazenamento no cliente, sobre o que as leituras
  trouxeram. Outro armazenamento alimenta a bolinha de presença; a cada conexão ele esquece o que
  guardou e a página relê, pelo servidor. O tema escolhido fica num cookie do navegador e a página
  carrega já nele (design system, "Tema claro e escuro").
- **Atividade (F1-06, `existe`).** Listas e não lidas no SWR, atualizadas pelos eventos. O destino
  é `/conversas/:id?mensagem=`, que carrega o histórico até a mensagem, destaca e foca. O alerta na
  tela sai em aba visível fora da conversa da mensagem.

**Notificação do navegador.**

- A permissão do navegador é pedida só quando a pessoa liga a opção (brief, item 6 do escopo).
- A notificação sai do evento do WebSocket, com o chat aberto em alguma aba (HLD, seção 4).
- O clique abre a conversa posicionada na mensagem.
- A opção fica no menu do usuário e é gravada no navegador. Só dispara com todas as abas escondidas,
  e uma vez só com várias abas.

**Reação a erros da API.** 401: "Sessão no cliente". Mensagem gravada com erro do agente:
"Conceitos transversais de implementação", seção "Erros".

**Agentes no cliente (F1-08, `existe`).**

- A lista de agentes e os administradores ficam no SWR; `agente_atualizado` atualiza a lateral, o
  diálogo e a lista de `@` sem nova requisição. A casca lê a lista no servidor, junto da lista de
  conversas, e a entrega ao SWR como valor inicial; o diálogo a relê pelo `GET /api/agentes` ao
  abrir. Sem a lista, a seção Agentes mostra só a ação, como no frame "Lista indisponível".
- O papel na tela vem de `administradores` (quem pede é administrador quando está nela), e não do
  membro da sessão, para mudar junto com a lista: a recusa `somente_administrador` relê a lista, e
  os botões somem. Sem a lista, o papel vem do membro da sessão, para a ação mostrar "Gerenciar
  agentes" ao administrador, como no frame "Lista indisponível, admin". A conferência que vale é a
  da API.
- Os erros de conectar e desconectar aparecem num toast, como desenham os frames "Erro ao
  conectar", "Sem papel ao conectar" e "Erro ao desconectar"; no erro, a confirmação fecha.
- O indicador do agente vem de `agentes_respondendo` e do `agente_respondendo`, e não do
  `digitando`. Some no evento falso, na chegada da mensagem do bot ou, por segurança, ao fim da
  `validade do identificador de pedido`, contada no cliente. O indicador e a resposta do agente são
  anunciados numa região `aria-live` educada. O cliente
  guarda os pedidos abertos por conversa, pelo `pedido_id`; a validade conta do momento em que o
  cliente soube do pedido (evento ou leitura), e não do `created_at`, para não depender do relógio
  do navegador. Cada leitura da conversa (abertura, atualização e a releitura de toda reconexão)
  troca os pedidos da conversa pelos de `agentes_respondendo`, com duas exceções, para uma leitura
  atrasada não desmentir um evento: o pedido já encerrado no cliente não reabre, e o aberto por
  evento só sai por uma leitura quando a conexão caiu e voltou depois dele. A aba guarda a
  atividade de todas as conversas, para não perder o evento que chega entre a leitura no servidor e
  a montagem da conversa. A mensagem do bot tira todos os
  pedidos daquele agente na conversa. O texto vai na linha e no componente do "digitando"
  ("Assistente está digitando…"; dois agentes, "A e B estão digitando…"; mais, "Há N agentes
  digitando…") e, enquanto algum agente responde, toma o lugar do aviso das pessoas. A chegada da
  mensagem do bot pelo evento, na conversa aberta, é anunciada como "Nova mensagem de <nome>." numa
  segunda região educada, só para leitor de tela. O texto não diz "respondeu", porque a mensagem
  também pode ser o "não consegui" ou o aviso de desconexão.
- Os erros ao lado da mensagem (não recebeu, limite de pedidos, agente desconectado) só aparecem
  para quem enviou, não são gravados e somem ao recarregar. O de agente desconectado traz os nomes
  dos administradores do `GET /api/agentes`, lidos do mesmo SWR, sem leitura própria, e sem quem
  enviou; sem administrador no workspace, fala na operação. Quando quem enviou é o único
  administrador, ou a lista não carregou, o aviso diz só que o agente não está conectado, sem
  nomes, para não indicar ninguém errado. Os de não recebeu e de limite vêm dos pedidos recusados
  que a Server Action do envio devolve, um por agente.
- A mensagem do bot (`autor.bot`) troca o avatar pelo do agente, mostra a marca de agente e o texto
  em blocos (cabeçalho, lista, tabela mono e parágrafo), montados como elementos a partir do texto,
  nunca como HTML (design system, "AgentText"). As ações são só Citar e Copiar texto.
- A lista de `@` parte da resposta de `mencionaveis` e a ajusta pela lista de agentes do SWR, que o
  `agente_atualizado` mantém: o agente que passou a desconectado sai, e o conectado que casa com a
  busca e ainda não está nela entra, na ordem por nome, sem a lista passar dos `resultados da busca
  de pessoas`. Assim ela muda sem nova requisição. Sem a lista de agentes, vale a resposta como veio.

## 9. Valores e configuração

**Valores de regra**

| Nome | Valor | Onde vale | Constante ou variável |
| --- | --- | --- | --- |
| Limite de pedidos por pessoa | 10 por minuto, em janela fixa (brief, RNF "Custo") | Serviço de agentes | Constante `REQUESTS_PER_MINUTE`, em `apps/agents/src/agents_service/rate_limit.py` |
| Teto de custo por pedido | US$ 0,01, com uma chamada ao modelo e até 500 tokens de saída no pedido comum (brief, "Custo por pedido"; spec da F1-08) | Serviço de agentes | Constantes `COST_CEILING_USD`, em `apps/agents/src/agents_service/attendance.py`, e `MAX_OUTPUT_TOKENS`, em `apps/agents/src/agents_service/models.py` |
| Tempo limite do disparo ao Serviço de agentes | 3 segundos (spec da F1-08) | `web` (BFF) | Constante `DISPATCH_TIMEOUT_MS`, em `apps/web/src/server/agent-requests.ts` |
| Tempo limite da chamada ao modelo | 20 segundos (spec da F1-08) | Serviço de agentes | Constante `MODEL_TIMEOUT_S`, em `apps/agents/src/agents_service/models.py` |
| Tempo limite do Redis no Serviço de agentes | 1 segundo, na conexão e em cada comando (plano da F08-T04) | Serviço de agentes | Constante `REDIS_TIMEOUT_S`, em `apps/agents/src/agents_service/rate_limit.py` |
| Tempo limite das rotas de bot | 5 segundos por chamada à API do chat (spec da F1-08) | Serviço de agentes | Constante `BOT_ROUTE_TIMEOUT_S`, em `apps/agents/src/agents_service/chat_api.py` |
| Tentativas de gravar a resposta | 3, com espera de 1 s e 2 s entre elas (revisão do PR #152) | Serviço de agentes | Constantes `REPLY_ATTEMPTS` e `REPLY_RETRY_WAIT_S`, em `apps/agents/src/agents_service/attendance.py` |
| Prazo da parada do Serviço de agentes | 25 segundos: o tempo limite do modelo mais o de uma rota de bot (revisão do PR #152) | Serviço de agentes | Constante `SHUTDOWN_GRACE_S`, no mesmo arquivo |
| Fuso padrão do pedido | `America/Sao_Paulo` | `web` (BFF) | Constante `DEFAULT_TIME_ZONE`, em `apps/web/src/lib/agents.ts` |
| Tempo de resposta na avaliação do agente | Até 5 segundos em p95 (PRD da F1-08) | Serviço de agentes (`avaliar`) | Constante `P95_LIMIT_MS`, em `apps/agents/src/agents_service/evaluation.py` |
| Tentativas do Worker | A definir | Worker | A definir |
| Validade da URL do PDF | A definir | API do chat | A definir |
| Duração da sessão | 30 dias sem uso (PRD da F1-01) | API do chat | Constante `SESSION_DURATION`, em `apps/chat-api/src/config/values.ts` |
| Tentativas de login e janela | 5 erradas seguidas; espera de 15 minutos (PRD da F1-01) | API do chat | Constantes `LOGIN_MAX_FAILURES` e `LOGIN_WAIT_MS`, no mesmo arquivo |
| Teto de tentativas de entrar por IP | 30 em 15 minutos | API do chat | Constantes `LOGIN_IP_CEILING` e `LOGIN_IP_CEILING_WINDOW_MS`, no mesmo arquivo |
| Regra da senha | Mínimo de 8 caracteres, com uma maiúscula, uma minúscula, um número e um símbolo (PRD da F1-01) | API do chat | Função `missingPasswordRules`, em `apps/chat-api/src/accounts/password-rule.ts` |
| Validade do identificador de pedido | 2 minutos (spec da F1-08) | API do chat e `web` (o sumiço do indicador do agente) | Constante `AGENT_REQUEST_VALIDITY_MS`, em `apps/chat-api/src/config/values.ts`, e a cópia de mesmo nome em `apps/web/src/lib/agent-activity.ts` |
| Retenção dos eventos de reconexão | 15 minutos (PRD da FD-03) | API do chat (Redis) | Constante `RECONNECT_RETENTION_MS`, em `apps/chat-api/src/config/values.ts` |
| Intervalo de conferência das sessões das conexões | 2 segundos; sustenta o fechamento em até 5 s (PRD da FD-03) | API do chat | Constante `SESSION_CHECK_INTERVAL_MS`, no mesmo arquivo |
| Tempo limite da consulta ao Banco de negócio | A definir | Serviço de agentes e Worker | A definir |
| Tamanho da página do histórico | 50 mensagens, em ordem cronológica; vale também para a leitura sem âncora (as mais recentes) | API do chat | Constante `MESSAGES_PER_PAGE`, em `apps/chat-api/src/config/values.ts` |
| Limite de membros para o "digitando" | 15; acima disso o aviso não é repassado nem mostrado (PRD da F1-04) | API do chat | Constante `TYPING_MEMBER_LIMIT`, no mesmo arquivo |
| Tempo para o "digitando" sumir | 5 segundos sem novo evento (spec da F1-04) | `web` | Constante `TYPING_EXPIRE_MS`, em `apps/web/src/lib/typing.ts` |
| Intervalo de envio do "digitando" | No máximo um a cada 3 segundos por conversa, no campo de mensagem (spec da F1-04) | `web` | Constante `TYPING_SEND_INTERVAL_MS`, no mesmo arquivo do `web` |
| Intervalo mínimo entre "digitando" | 1 segundo por pessoa e conversa; o repetido antes disso é ignorado (spec da F1-04) | API do chat | Constante `TYPING_MIN_INTERVAL_MS`, em `apps/chat-api/src/config/values.ts` |
| Tamanho do nome do canal | 1 a 80 caracteres | API do chat e `web` | Constante `CHANNEL_NAME_MAX`, no mesmo arquivo, e a cópia em `apps/web/src/lib/schemas.ts` (projetos independentes, [ADR 0017](adr/0017-projetos-pnpm-independentes.md)) |
| Tamanho da mensagem | Até 4.000 caracteres | API do chat, `web` e Serviço de agentes (texto do pedido e corte da resposta) | Constante `MESSAGE_TEXT_MAX`, no mesmo arquivo, e as cópias em `apps/web/src/lib/schemas.ts` e em `apps/agents/src/agents_service/chat_api.py` |
| Convidados por pedido | Até 100 | API do chat | Constante `INVITE_MAX`, no mesmo arquivo |
| Formato do @usuário | 3 a 30 caracteres: letras minúsculas, números, `.`, `-` e `_` (PRD da F1-03) | API do chat | Constantes `USERNAME_MIN_LENGTH` e `USERNAME_MAX_LENGTH`, no mesmo arquivo; função `isValidUsername`, em `apps/chat-api/src/accounts/username-rule.ts` |
| Resultados da busca de pessoas | No máximo 20 | API do chat e `web` (a lista de `@`) | Constante `PEOPLE_SEARCH_LIMIT`, no mesmo arquivo, e a cópia `MENTION_LIST_LIMIT` em `apps/web/src/lib/mentions.ts` |
| Prazo para editar e apagar | 4 horas depois do envio (PRD da F1-05) | API do chat e `web` | Constante `EDIT_WINDOW_MS`, em `apps/chat-api/src/config/values.ts`, e a cópia em `apps/web/src/lib/messages.ts` |
| Tamanho do trecho da citação | 140 caracteres, contados como caracteres de verdade (spec da F1-05) | API do chat e `web` | Constante `QUOTE_EXCERPT_MAX`, no mesmo arquivo, e a cópia em `apps/web/src/lib/messages.ts` |
| Tamanho da página de Atividade | 50 notificações (spec da F1-06) | API do chat | Constante `NOTIFICATIONS_PER_PAGE`, em `apps/chat-api/src/config/values.ts` |
| Limites do Perfil | Nome de 1 a 80 caracteres; cargo até 80; telefone até 30; mensagem de status até 100 (PRD da F1-07) | API do chat e `web` | Constantes `PERSON_NAME_MAX`, `JOB_TITLE_MAX`, `PHONE_MAX` e `STATUS_TEXT_MAX`, em `apps/chat-api/src/config/values.ts`, e as cópias em `apps/web/src/lib/schemas.ts` |
| Tamanho da descrição do agente | 1 a 500 caracteres (plano da F08-T01) | API do chat | Constante `AGENT_DESCRIPTION_MAX`, em `apps/chat-api/src/config/values.ts` |
| Agentes por catálogo | Até 100 por registro (plano da F08-T01) | API do chat | Constante `CATALOG_MAX`, no mesmo arquivo |
| Espera entre tentativas do registro do catálogo | Começa em 1 s e dobra a cada falha, até 30 s, sem limite de tentativas | Serviço de agentes | Constantes `RETRY_FIRST_S` e `RETRY_MAX_S`, em `apps/agents/src/agents_service/registration.py` |
| Lista de emojis de status | 💬 🎧 📅 🍽️ 🏠 🌴 🤒 (PRD da F1-07) | API do chat e `web` | Constante `STATUS_EMOJIS`, no mesmo arquivo, e a cópia em `apps/web/src/lib/people.ts` |
| Espera para ficar ausente | 30 segundos sem conexão (PRD da F1-07) | API do chat | Constante `AWAY_WAIT_MS`, em `apps/chat-api/src/config/values.ts` |
| Validade da escolha de tema | 1 ano (spec da F1-07) | `web` | Constante `THEME_MAX_AGE_SECONDS`, em `apps/web/src/lib/theme.ts` |

**Variáveis de ambiente**

A lista, o tipo e o padrão de cada variável da API do chat, do `web` e do Serviço de agentes estão nos schemas apontados em "Onde mora cada fato". O que cada contêiner recebe está no HLD, seção 8, "Configuração e segredos".

## 10. Ambiente de desenvolvimento

O que substitui cada serviço de produção está no HLD, seção 9, "Implantação e ambientes". O
`compose.yaml` da raiz sobe os serviços; os comandos estão no `AGENTS.md` de cada app.

- **Serviços presentes:** `web`, `chat-api`, Postgres, o substituto do S3 (SeaweedFS) o `e2e` (atrás do `profile` `e2e`), o `chat-events` e o Redis, que entra com a FD-03
  para os eventos de reconexão: a `chat-api` exige `REDIS_URL` para subir e só sobe depois de o
  Redis estar saudável. O Serviço de agentes (`agents`) usa o mesmo Redis para o limite de pedidos;
  o Worker entra com a FD-05, também nesse Redis. O `chat-events` compila o pacote de eventos para `dist/` e o vigia com o `tsc --watch`;
  `chat-api` e `web` só sobem depois de o primeiro `dist` existir, e leem o `dist` pelo hard link do `file:`,
  que o `tsc` reescreve no lugar. Um arquivo novo no pacote não ganha o link e pede reinstalar nos dois projetos.
- **Contêiner das apps:** a imagem não guarda dependências. O repositório inteiro é montado em
  `/workspace`, e o contêiner, ao subir, roda `pnpm install` e fica de pé sem iniciar a app; o
  servidor de desenvolvimento é iniciado à mão, dentro dele. O `node_modules` fica na pasta do
  host, e só o contêiner instala ou adiciona dependências: rodar o pnpm também no host faz os
  dois lados disputarem a mesma pasta. No `agents`, o contêiner roda `uv sync`, e o venv fica
  dentro do contêiner, fora da pasta montada, com o cache do uv num volume: o venv aponta para o
  Python da imagem, que não existe no host. O contêiner roda com o uid 1000, como o `node` das
  outras imagens, para o que ele grava na pasta montada continuar do usuário do host.
- **Testes:** os testes E2E da API do chat usam um banco `chat_test`, que o setup dos testes
  cria e migra. Os testes unitários e de componente do `web` rodam no próprio contêiner `web`,
  sem navegador. Os testes do `agents` rodam no próprio contêiner, sem outro serviço. A CI repete essas conferências a cada PR (`AGENTS.md` da raiz, "CI"). Os testes de navegador rodam num serviço `e2e` do Compose, com a imagem oficial
  do Playwright, atrás de um `profile` para não subir por padrão; `scripts/e2e.sh` cria as contas de teste com o comando `contas`, troca o servidor do `agents` por um em modo de teste (abaixo) e o devolve no fim, roda a suíte e, num segundo passo, para a `chat-api` para provar a porta "Erro de sessão".
- **Agentes no ambiente local (F1-08, `existe`):** o `agents` recebe `REDIS_URL` e os tokens de
  serviço e de bot com valores falsos fixos no `compose.yaml`, e carrega o `apps/agents/.env`
  (`env_file`, opcional) para `MODEL` e `MODEL_API_KEY`, que ficam só no `.env`, fora do
  repositório; sem ele, o contêiner sobe, mas o servidor não. Os testes de navegador, na máquina e
  na CI, sobem o `agents` com `AGENTS_ENV=test` e `MODEL=teste/eco`, o modelo falso que responde
  sempre do mesmo jeito; a marca `#lento` no pedido o faz demorar, para o teste agir com o pedido
  aberto. Os testes do projeto Python não dependem do `.env`: eles mesmos definem as variáveis.
- **Avaliação do agente (F1-08, `existe`):** o comando `avaliar` roda à mão, fora da CI, contra o
  modelo real. Os casos ficam num EvalSet do ADK na pasta do agente e passam pelo mesmo atendimento
  da rota, com o tempo limite, o teto de custo e o log de verdade; só a gravação na API do chat é
  trocada por uma captura, e por isso não há membro, conversa nem conta de `limite de pedidos por
  pessoa`. Reprova quando algum caso descumpre as regras do grupo dele, quando o p95 passa do
  `tempo de resposta na avaliação do agente` ou quando um pedido passa do `teto de custo por pedido`.
  A comparação entre versões, com todos os casos, é da FD-07.
- **Bancos e usuários:** uma instância de Postgres com os três bancos, criados na primeira subida
  por `docker/postgres/init.sql`.

  | Banco | Dono | Acesso de leitura |
  | --- | --- | --- |
  | `chat` | `chat_api` | — |
  | `agents` | `agents` | — |
  | `business` | `postgres` (o script de carga) | `business_readonly`, só `SELECT` ([ADR 0013](adr/0013-somente-leitura-banco-e-codigo.md)) |

- **Armazenamento de objetos:** o SeaweedFS sobe sem bucket e sem credenciais; os dois entram com
  o código do Worker e da URL assinada. O navegador baixa o PDF direto pela URL assinada, e por
  isso ela precisa apontar para um endereço que o navegador alcança, e não para o nome do
  contêiner (pendência em "Questões em aberto").

## 11. Decisões

| ADR | Decisão | Status |
| --- | --- | --- |
| [0017](adr/0017-projetos-pnpm-independentes.md) | Três projetos pnpm independentes, sem workspace | aceita |
| [0018](adr/0018-typeorm-api-do-chat.md) | TypeORM na API do chat | aceita |
| [0019](adr/0019-socket-io-tempo-real.md) | Socket.IO no tempo real | aceita |
| [0020](adr/0020-dados-de-negocio-pessoa-a-pessoa.md) | Mensagem de dados de negócio emitida pessoa a pessoa no WebSocket | aceita |
| [0021](adr/0021-contadores-gravados.md) | Contadores de não lidas e de menções gravados na transação | aceita |
| [0022](adr/0022-uuid-v7.md) | UUID v7 como id, gerado na aplicação | aceita |
| [0023](adr/0023-scrypt-hash-de-senha.md) | scrypt do `@nestjs/authentication` como hash de senha | aceita |
| [0024](adr/0024-server-actions-nas-mutacoes.md) | Mutações do navegador ao BFF por Server Actions | aceita |
| [0025](adr/0025-publicacao-direta-depois-do-commit.md) | Evento publicado direto depois do commit, sem tabela de saída | aceita |

As decisões que mudam o desenho estão no HLD, seção 10.

## 12. Questões em aberto

**Estrutura e bibliotecas**

- [ ] Biblioteca da fila no Redis (arq, Celery ou RQ).
- [ ] Biblioteca do PDF (WeasyPrint, ReportLab ou fpdf2).
- [ ] Acesso ao Banco dos agentes e migrações (SQLAlchemy com Alembic, ou SQL cru); com ela, o
      dono do schema desse banco. Necessário a partir da F1-12, com as sessões gravadas do ADK.
- [ ] Parser da conferência de somente leitura (pglast ou sqlglot).
- [ ] Biblioteca de log estruturado (pino e structlog, ou o logger de cada framework). O `agents`
      usa, provisoriamente, o JSON da biblioteca padrão ("Logs").
- [ ] Porquê das escolhas sem motivo registrado: App Router, SWR, FastAPI próprio, uv, ruff, mypy e
      pytest; ADRs 0017, 0018, 0019, 0021 e 0022.

**Componentes**

- [ ] Tipos de peça e dependências permitidas na API do chat, no Serviço de agentes e no Worker, e
      no `web`, com o diagrama.
- [ ] Módulos de domínio da API do chat e do `web`.

**Conceitos transversais**

- [ ] Como o BFF obtém o IP do navegador atrás do proxy (depende da PaaS, ainda aberta no HLD).
- [ ] Função única que monta a mensagem para cada destinatário.
- [ ] Regra geral de onde a transação começa e como passa entre módulos (resolvida só para os
      pedidos aos agentes, em "Transações").
- [ ] Campos de correlação dos logs.
- [ ] O que nunca vai para o log, além do que o HLD já diz.

**Dados e interfaces**

- [ ] Diagrama de entidades e relações; forma das tabelas.
- [ ] Paginação das listas além do histórico (o do histórico é por âncora, em "Interfaces").
- [ ] Índice das rotas (BFF, API do chat para o BFF e para os bots, Serviço de agentes) e lista
      de eventos do WebSocket.

**Estados, regras e processos**

- [ ] Subseções de "Estados e regras": resposta a uma pergunta como pedido novo ou continuação,
      pergunta pendente (quando termina) e consulta a dados de negócio (comparação do lastro).
- [ ] Tarefa: concluir uma já concluída, ou reabrir uma aberta.
- [ ] Idempotência da tarefa do PDF (chave no S3, entrega única) e outras rotinas (retenção dos
      PDFs, perguntas pendentes vencidas).

**Valores, configuração e ambiente**

- [ ] Valores de regra marcados "A definir" em "Valores e configuração".
- [ ] Nomes, projetos e origem das variáveis de ambiente.
- [ ] Diferenças do ambiente local que mudam o código ou os testes.
- [ ] Endereço usado para assinar a URL do PDF no ambiente local (alcançável pelo navegador, e
      não o nome interno do contêiner do S3).
