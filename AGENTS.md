# AGENTS.md

## Documentos

Em `docs/` estão os documentos que definem o produto, a arquitetura e os detalhes de implementação. Abaixo estão os principais do projeto:

1. `docs/product-brief.md`: o quê e para quem. Escopo do MVP, o que fica fora, planos e métricas.
2. `docs/hld.md`: High-level design, documento de arquitetura de alto nível. Aqui ficam as decisões de arquitetura, os fluxos principais e a visão geral do sistema.
3. `docs/lld.md`: Low-level design, documento de arquitetura de baixo nível. Aqui ficam os detalhes de implementação.
4. `docs/design-system.md`: linguagem visual da interface. Aqui ficam os tokens de cor, tipografia, espaçamento, raio e sombra, os estados de interação, os componentes, o comportamento responsivo e o fluxo de trabalho com o Figma.
5. `GLOSSARY.md`, na raiz: o vocabulário do domínio do produto. Use esses termos nos documentos e no planejamento.
6. `docs/roadmap.md`: funcionalidades por fase, com dependências, bloqueios e status. Consulte ao escolher a próxima tarefa ou planejar uma funcionalidade.

Cada projeto tem o próprio `AGENTS.md`, com os comandos, as particularidades da stack e as práticas de código dele:

- `apps/chat-api/AGENTS.md`: API em NestJS.
- `apps/web/AGENTS.md`: frontend em Next.js.
- `apps/agents/AGENTS.md`: Serviço de agentes em Python, com Google ADK e FastAPI.

**Onde cada informação mora**

- **O que o sistema faz** fica em `docs/`: escopo, arquitetura, esquema, contrato, regras de negócio e configuração.
- **Nunca nos dois.** Uma informação tem um dono só, e o outro arquivo aponta para ele pelo nome do documento e da seção, sem repetir o conteúdo.
- **O status do roadmap anda com o trabalho.** A spec ou o ticket que planeja uma linha do `docs/roadmap.md` muda o Status dela para Especificada e preenche o Plano; o PR que a entrega muda para Concluída.
- **HLD e LLD mudam pela skill deles.** Quando uma tarefa muda algo que o `docs/hld.md` ou o `docs/lld.md` registra, carregue a skill `hld` ou `lld` e use o modo atualizar antes de editar o arquivo.
- **Informações que deveriam estar nos arquivos de memória** como AGENTS.md e rules, não devem ser repetidas nos documentos de arquitetura. Faça ponteiros destes arquivos para os arquivos de memória correspondentes.

## Execução no Docker

Tudo roda dentro dos contêineres do Docker Compose: instalação de dependências, servidor de desenvolvimento, testes, lint, compilação do TypeScript e qualquer outro comando do projeto. **Nunca rode `pnpm`, `node`, `npx`, `uv` ou `python` direto na máquina.**

O ambiente de desenvolvimento usa o `compose.yaml`, na raiz, com sete serviços:

| Serviço | O que é | Endereço na máquina | Endereço entre contêineres |
| --- | --- | --- | --- |
| `web` | Frontend em Next.js | `http://localhost:3000` | `http://web:3000` |
| `chat-api` | API em NestJS, REST e WebSocket | `http://localhost:3001` | `http://chat-api:3001` |
| `agents` | Serviço de agentes em Python, com Google ADK e FastAPI | `http://localhost:3002` | `http://agents:3002` |
| `postgres` | PostgreSQL, com os bancos `chat`, `agents` e `business` | `localhost:5432` | `postgres:5432` |
| `s3` | Emulador do S3 (`seaweedfs`) | `http://localhost:8333` | `http://s3:8333` |
| `redis` | Redis, com os eventos de reconexão do WebSocket | `localhost:6379` | `redis:6379` |
| `chat-events` | Compila o `packages/chat-events` para `dist/` e o recompila a cada mudança; não tem endereço | — | — |

Os contêineres `web`, `chat-api` e `agents` instalam as dependências ao subir e depois ficam parados, sem iniciar a aplicação. Os comandos rodam neles com `docker compose -f compose.yaml exec <serviço> <comando>` e os de cada projeto estão no `AGENTS.md` dele.

### Subir e derrubar

```bash
docker compose -f compose.yaml up -d --build --wait
docker compose -f compose.yaml exec web pnpm dev --hostname 0.0.0.0
docker compose -f compose.yaml exec chat-api pnpm start:dev
docker compose -f compose.yaml exec agents uv run uvicorn agents_service.main:app --reload --host 0.0.0.0 --port 3002
```

O `--wait` segura o primeiro comando só até o `postgres` e o `s3` ficarem prontos. A instalação das dependências continua dentro de `web`, `chat-api` e `agents` depois disso e, na primeira subida, leva alguns minutos: acompanhe com `docker compose -f compose.yaml logs -f <serviço>` antes de rodar os outros. As migrações não rodam na subida. Os outros ficam presos ao terminal, então rode cada um em segundo plano. O `--hostname 0.0.0.0` da web e o `--host 0.0.0.0` dos agentes são necessários para que aceitem conexões de fora do contêiner.

**Derrubar**

```bash
docker compose -f compose.yaml down
```

**Procedimentos raros**

**Recomeçar do zero.** Para apagar os dados e recriar o banco:

```bash
docker compose -f compose.yaml down -v
```

O `-v` apaga os volumes do banco e do armazenamento: na próxima subida, o script de `docker/postgres/init/` recria os bancos e os papéis, sem tabelas. Depois, suba o ambiente como em "Subir e derrubar".

**A instalação falhou.** O contêiner `web`, `chat-api` ou `agents` fica de pé mesmo quando o `pnpm install` ou o `uv sync` falha, então o erro só aparece no log:

```bash
docker compose -f compose.yaml logs chat-api
```

Depois do conserto, rode a instalação de novo no contêiner, com `docker compose -f compose.yaml exec chat-api pnpm install` (ou `exec agents uv sync`).

### Testes de navegador

O serviço `e2e` (imagem oficial do Playwright) fica atrás do `profile` `e2e` e não sobe por padrão. Rode `./scripts/e2e.sh`; o detalhe está no `apps/web/AGENTS.md`.

### CI

O GitHub Actions (`.github/workflows/ci.yml`) roda em todo PR para a `main` e em cada push nela, nos contêineres do Compose, as conferências `chat-events`, `chat-api`, `web`, `agents` e `navegador`. Para rodar uma delas na máquina, com o ambiente parado ou ocioso (o build do `web` reescreve o `.next` do servidor de desenvolvimento):

```bash
./scripts/ci.sh <chat-events|chat-api|web|agents|navegador>
```

PR que só muda arquivos `.md` não sobe o ambiente: o job `mudancas` detecta isso, e as cinco conferências terminam verdes em segundos. Basta abrir o PR, sem cancelar a CI nem tirar a proteção.

Na falha do `navegador`, os rastros do Playwright e os logs das aplicações ficam no artefato `navegador` da execução. Não há repetição automática de teste. Os nomes das cinco conferências são o contrato com a proteção da `main`: ao renomear um job, atualize o `scripts/proteger-main.sh` e aplique-o de novo.

### Rede entre serviços

Na conexão entre serviços (banco, storage), seja em variável de ambiente, arquivo de configuração ou código, **o host é sempre o nome do serviço do Compose**, como na coluna "Endereço entre contêineres" da tabela, e nunca `localhost` nem `127.0.0.1`: dentro de um contêiner, `localhost` é o próprio contêiner.

**Exceção:** quando o processo fala com algo que roda no mesmo contêiner, o endereço é `127.0.0.1`. É o caso do healthcheck de um serviço, que confere o próprio contêiner, e de um teste que abre um servidor temporário no contêiner onde roda.

## Agentes e Google ADK

**Sempre que a tarefa envolver agentes ou o `apps/agents`, leia antes o `apps/agents/AGENTS.md` e consulte a documentação do ADK pelo MCP `adk-docs`**, seja para planejar, seja para escrever código. O `apps/agents/AGENTS.md` diz como consultar o MCP e quais skills carregar.

## Design e Figma

O Figma é a ferramenta de design do projeto, acessada pelo servidor MCP do plugin `figma`.

**Arquivo do Figma:** <https://www.figma.com/design/GXeHfkmxrSH9mGMHTweQSP/slack--Copy->

**Sempre que a tarefa envolver design ou interface, leia antes o `docs/design-system.md`**, seja para desenhar no Figma, seja para implementar uma tela ou um componente no código. Ele define os tokens, os componentes e o fluxo de trabalho com o Figma (sincronia, passos do Figma para o código, assets e validação visual), e as regras dele são obrigatórias.

## Convenções de Git

- **Branch principal:** `main`. Nunca faça commit direto nela.
- **Proteção da `main`:** o GitHub só aceita merge por PR com as cinco conferências da CI verdes, inclusive de administradores, sem exigir revisão aprovada. O comando que aplica a proteção e o que a desfaz estão no `scripts/proteger-main.sh`; rodar qualquer um dos dois exige a confirmação do usuário.
- **Branches de trabalho:** `feature/*`, `bugfix/*`, `hotfix/*` e `docs/*`, criadas a partir da `main` e integradas por pull request.
- **Commits:** mensagens curtas e descritivas, focadas no porquê da mudança.
- **Merge:** o merge é decisão do usuário. O agente só o faz quando o usuário autoriza expressamente aquele PR ou aquela tarefa. Sem autorização expressa, o agente não faz o merge, e uma negação do `gh pr merge` não se contorna por outro caminho.

## Consulta à documentação de bibliotecas

Quando precisar consultar a documentação de uma biblioteca, use o context7 para buscar informações atualizadas e precisas.

## Agent Skill Usage

Sempre carregue as skills necessárias para a tarefa em questão.
Existem diversas skills de convenções e boas práticas que podem ser carregadas conforme a necessidade da tarefa, além das específicas para cada domínio ou tecnologia utilizada.

Quando uma skill diverge dos arquivos de memory ou rules, o que está no AGENTS.md ou rules prevalece.