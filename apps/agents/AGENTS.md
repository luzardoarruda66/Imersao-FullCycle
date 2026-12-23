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

### Variáveis e modelo

As variáveis estão no `.env.example`. No Compose, elas vêm do `compose.yaml`, menos `MODEL` e `MODEL_API_KEY`, que você põe no `.env` desta pasta (fora do git; no local, um modelo Flash do Gemini). Sem elas, o servidor não sobe. O Compose só lê o `.env` ao criar o contêiner: depois de mudá-lo, rode `docker compose -f compose.yaml up -d agents`, porque o `restart` mantém os valores antigos.

Para subir o servidor sem provedor nem chave, use o modelo falso (LLD, "Ambiente de desenvolvimento"); um pedido com `#lento` no texto demora a ser respondido:

```
docker compose exec -e AGENTS_ENV=test -e MODEL=teste/eco agents uv run uvicorn agents_service.main:app --reload --host 0.0.0.0 --port 3002
```

O `scripts/e2e.sh` faz essa troca sozinho e reinicia o contêiner, o que encerra o que estiver rodando nele.

### Avaliação do agente

Rode antes de trocar a instrução ou o modelo do `@assistente`. Ela chama o modelo real, com custo, e fica fora da CI:

```
docker compose exec agents uv run avaliar                                      # todos os casos
docker compose exec agents uv run avaliar --casos idioma-01 manipulacao-03     # só estes
```

- Imprime a tabela em Markdown, pronta para o PR, e sai com código 1 quando reprova. O log e as respostas ficam em `.avaliacao/`, fora do git.
- As regras são expressões regulares: num caso reprovado, leia a resposta em `.avaliacao/` antes de mexer na instrução, porque o erro pode ser da regra.
- Os casos estão em `src/agents_service/agents/assistente/assistente_f1_08.evalset.json`, no formato EvalSet do ADK, o mesmo da aba Eval do `adk web`. O prefixo do `eval_id` é o grupo, que decide as regras aplicadas.

### Logs

- Saem em JSON no terminal do `uvicorn`, e não no `docker compose logs agents`, que só mostra a instalação: o servidor sobe por `exec`. No `scripts/e2e.sh`, ficam em `.ci-logs/agents.log`.
- Os loggers do ADK, do LiteLLM e dos clientes HTTP são mudos de propósito (`src/agents_service/logs.py`): eles gravam o texto do pedido e o corpo do erro do provedor, que nunca vão para o log (LLD, "Logs"). Uma falha do modelo aparece só com o tipo da exceção. Para ver o erro inteiro, reproduza o pedido no `adk web`, que não passa por essa configuração.
- Biblioteca nova que registre conteúdo entra em `SILENCED_LOGGERS`. Em código nosso, registre `type(error).__name__`, nunca a mensagem da exceção.

## Práticas de código

As regras do ADK e do FastAPI (uma pasta por agente, com `agent.py` e `tools.py`, Runner, sessões, configuração e testes) estão em `.claude/rules/adk.md`, na raiz do repositório.
