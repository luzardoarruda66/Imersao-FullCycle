---
paths:
  - "apps/agents/**"
---

# Google ADK e FastAPI no Serviço de agentes

Regras de framework tiradas da documentação do ADK (adk.dev, pelo MCP `adk-docs`) e da skill `google-agents-cli-adk-code`, complementando o `apps/agents/AGENTS.md`. As decisões do produto ficam no `docs/lld.md`; aqui fica só como o ADK e o FastAPI as implementam. Um item que o LLD marca "a definir" continua aberto: a regra diz como o ADK faz, não escolhe por ele. Antes de usar uma API do ADK, confira na documentação: a versão do projeto (2.x) é mais nova que a maior parte do que se sabe dele.

## Um agente, uma pasta

Cada agente é um subpacote de `src/agents_service/agents/` ([ADR 0008](../../docs/adr/0008-agentes-como-modulos.md)), com tudo o que é só dele:

```
src/agents_service/agents/<nome>/
  __init__.py    from . import agent   (convenção do ADK: é por ele que o `adk web` acha o agente)
  agent.py       root_agent, a instrução e o App; nenhuma tool aqui
  tools.py       as function tools do agente
  <outros>.py    o que for só desse agente: schemas, consultas, callbacks
```

- O `agent.py` expõe `root_agent` e `app = App(name="<nome>", root_agent=root_agent)`, com o nome do `App` igual ao da pasta.
- A instrução fica no `agent.py`; só vai para um `prompt.py` da pasta quando crescer a ponto de atrapalhar a leitura.
- Function tools ficam no `tools.py`, nunca no `agent.py`. O ADK manda a docstring da tool ao modelo; o parâmetro `tool_context: ToolContext` fica fora dela.
- Uma tool devolve toda falha como dict (`{"status": "error", "message": ...}`): uma exceção encerra a execução do agente.
- Código usado por mais de um agente (o cliente da API do chat, por exemplo) fica fora de `agents/`, num módulo irmão dentro de `agents_service/`.
- Sub-agentes são criados por funções-fábrica (`sub_agents=[create_x()]`): uma instância só pode ter um pai.
- No 2.x, `SequentialAgent`, `ParallelAgent` e `LoopAgent` estão obsoletos; um fluxo fixo de passos é um `Workflow` de grafo.

## Runner e sessões

- As rotas do FastAPI chamam o `Runner` do agente; não use o `get_fast_api_app` do ADK, que traz rotas próprias (LLD, seção 1: FastAPI próprio).
- Um `Runner` por agente, montado uma vez no `lifespan` da app, com `Runner(app=..., session_service=...)`: pelo `app=`, os plugins e a configuração do `App` valem.
- O `session_service` é injetado, nunca criado dentro da rota. Qual serviço de sessão usa o Banco dos agentes depende do acesso a esse banco, que está "a definir" no LLD.
- Rotas e tools que fazem E/S são `async`.

## Configuração e testes

- Variáveis de ambiente só pelo `Settings` de `src/agents_service/config.py` (pydantic-settings), lido no `lifespan`: a falta de uma obrigatória derruba a subida com o nome dela.
- Testes de rota usam o `TestClient` dentro de `with`, para o `lifespan` rodar.
- Os testes espelham o código: `tests/agents/<nome>/test_tools.py` para o agente `<nome>`; o que é comum fica em `tests/`.

## Desenvolvimento

O `adk web` abre a interface de teste do ADK sobre os agentes, sem passar pelo FastAPI do serviço:

```
docker compose exec agents uv run adk web --host 0.0.0.0 --port 3002 src/agents_service/agents
```

Ele usa a mesma porta do serviço: pare o `uvicorn` antes.
