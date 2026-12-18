# AGENTS.md

Serviço de agentes do Full Cycle Chat: Python, Google ADK e FastAPI, gerenciado pelo uv (LLD, seção 1). O Worker entra neste mesmo projeto, como outro processo, na FD-05.

## Google ADK

Este projeto usa o ADK 2.x, provavelmente mais novo que o que você conhece. Consulte a documentação pelo MCP `adk-docs` (`.mcp.json` da raiz, índice em https://adk.dev/llms.txt) e carregue a skill `google-agents-cli-adk-code` antes de escrever código do ADK. A skill `google-agents-cli-workflow` pressupõe o `agents-cli` e o modelo de implantação no GCP; este projeto não usa nenhum dos dois.

## Ambiente de desenvolvimento

Tudo roda em contêineres, pelo `compose.yaml` da raiz. O uv roda só dentro do contêiner, nunca na máquina. O venv fica dentro do contêiner, em `/home/app/.venv`, e não na pasta montada; o cache do uv fica no volume `uv-cache`. O contêiner roda com o uid 1000, como os outros, então o que ele grava na pasta fica com o seu usuário.

```
docker compose up -d --build agents          # na raiz; o contêiner roda `uv sync` ao subir e fica parado
docker compose logs -f agents                # acompanha o uv sync
docker compose exec agents uv run uvicorn agents_service.main:app --reload --host 0.0.0.0 --port 3002
docker compose exec agents uv add <pacote>   # ou `uv add --dev <pacote>`
docker compose exec agents sh                # shell dentro do contêiner
```

A app responde em http://localhost:3002; a rota de saúde é `GET /health`.

Conferências (as mesmas da CI, `./scripts/ci.sh agents`):

```
docker compose exec agents uv run ruff format --check
docker compose exec agents uv run ruff check
docker compose exec agents uv run mypy
docker compose exec agents uv run pytest
```

Snapshot do contrato: `docker compose exec agents uv run openapi` regrava `openapi.json`; o teste falha quando ele fica velho.

As variáveis de ambiente estão no `.env.example`; no Compose, elas vêm do `compose.yaml`.

## Práticas de código

As regras do ADK e do FastAPI (uma pasta por agente, com `agent.py` e `tools.py`, Runner, sessões, configuração e testes) estão em `.claude/rules/adk.md`, na raiz do repositório.
