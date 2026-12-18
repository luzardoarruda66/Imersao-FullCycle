# AGENTS.md

Serviço de agentes do Full Cycle Chat: Python, Google ADK e FastAPI, gerenciado pelo uv (LLD, seção 1). O Worker entra neste mesmo projeto, como outro processo, na FD-05.

## Google ADK

**Sempre consulte a documentação do ADK pelo MCP `adk-docs` antes de escrever ou mudar código de agente**, e carregue a skill `google-agents-cli-adk-code`. O projeto usa o ADK 2.x, mais novo que a maior parte do que se sabe dele. Se o MCP não responder, o índice está em https://adk.dev/llms.txt. A skill `google-agents-cli-workflow` pressupõe o `agents-cli` e a implantação no GCP, e este projeto usa uv à mão e a PaaS do HLD.

## Ambiente de desenvolvimento

A subida, o servidor de desenvolvimento e o endereço estão no `AGENTS.md` da raiz, em "Execução no Docker". Particularidades deste contêiner:

- O venv fica dentro do contêiner, em `/home/app/.venv`, e não na pasta montada; o cache do uv fica no volume `uv-cache`. Por isso o editor na máquina não enxerga o venv.
- O contêiner roda com o uid 1000, então o que ele grava na pasta fica com o seu usuário.
- A rota de saúde é `GET /health`.

```
docker compose exec agents uv add <pacote>   # ou `uv add --dev <pacote>`
docker compose exec agents sh                # shell dentro do contêiner
```

Conferências (as mesmas da CI, `./scripts/ci.sh agents`):

```
docker compose exec agents uv run ruff format --check
docker compose exec agents uv run ruff check
docker compose exec agents uv run mypy
docker compose exec agents uv run pytest
```

Snapshot do contrato: `docker compose exec agents uv run openapi` regrava `openapi.json`; o teste falha quando ele fica velho.

As variáveis de ambiente estão no `.env.example`. No Compose, elas vêm do `compose.yaml`; o `.env` desta pasta fica fora do git.

## Práticas de código

As regras do ADK e do FastAPI (uma pasta por agente, com `agent.py` e `tools.py`, Runner, sessões, configuração e testes) estão em `.claude/rules/adk.md`, na raiz do repositório.
