#!/usr/bin/env bash
# As conferências da CI (spec da FD-08), nos contêineres do Compose. Uso: ./scripts/ci.sh <chat-events|chat-api|web|agents|navegador>
# Na máquina, use com o ambiente parado ou ocioso: o build do `web` reescreve o `.next` do servidor de desenvolvimento.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE="docker compose -f compose.yaml"

# Um contêiner descartável do serviço, com o comando no lugar do `pnpm install && tail` da imagem.
run() { $COMPOSE run --rm --no-deps -T -e CI=true "$1" sh -ec "$2"; }

# Repete a condição até valer, por no máximo 4 minutos.
wait_for() {
  local limit=$((SECONDS + 240))
  until eval "$2"; do
    if ((SECONDS > limit)); then echo "esgotou o tempo esperando $1" >&2; exit 1; fi
    sleep 3
  done
}

case "${1:-}" in
  chat-events)
    $COMPOSE build chat-events
    run chat-events 'pnpm install --frozen-lockfile; pnpm build; pnpm test'
    ;;
  chat-api)
    $COMPOSE up -d --build --wait chat-events postgres redis
    $COMPOSE build chat-api
    # `test:e2e` confere o snapshot OpenAPI; `migration:run` e `migration:check`, as entidades contra as migrações.
    run chat-api 'pnpm install --frozen-lockfile; pnpm lint; pnpm build; pnpm test; pnpm test:e2e; pnpm migration:run; pnpm migration:check'
    ;;
  web)
    $COMPOSE up -d --build --wait chat-events
    $COMPOSE build web
    # O build vem antes dos tipos: é ele que gera os tipos das rotas.
    run web 'pnpm install --frozen-lockfile; pnpm lint; pnpm build; pnpm typecheck; pnpm test'
    ;;
  agents)
    $COMPOSE build agents
    # `--locked` falha se o `uv.lock` não bate com o `pyproject.toml`; o teste do snapshot confere o `openapi.json`.
    run agents 'uv sync --locked; uv run ruff format --check; uv run ruff check; uv run mypy; uv run pytest'
    ;;
  navegador)
    $COMPOSE up -d --build --wait chat-events postgres redis
    $COMPOSE build chat-api web
    run chat-api 'pnpm install --frozen-lockfile; pnpm migration:run'
    run web 'pnpm install --frozen-lockfile'
    $COMPOSE up -d --wait
    # Os contêineres instalam ao subir; só depois disso (quando resta o `tail`) os servidores podem começar.
    for service in chat-api web; do
      wait_for "a instalação em $service" "$COMPOSE top $service | grep -v 'sh -c' | grep -q 'tail -f'"
    done
    mkdir -p .ci-logs && chmod a+rwx .ci-logs
    $COMPOSE exec -d chat-api sh -c 'pnpm start:dev > /workspace/.ci-logs/chat-api.log 2>&1'
    $COMPOSE exec -d web sh -c 'pnpm dev --hostname 0.0.0.0 > /workspace/.ci-logs/web.log 2>&1'
    wait_for "a chat-api responder" 'curl -s -o /dev/null http://localhost:3001'
    wait_for "o web responder" 'curl -sf -o /dev/null http://localhost:3000/entrar'
    ./scripts/e2e.sh
    ;;
  *)
    echo "uso: $0 <chat-events|chat-api|web|agents|navegador>" >&2
    exit 2
    ;;
esac
