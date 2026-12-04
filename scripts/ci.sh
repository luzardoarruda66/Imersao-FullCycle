#!/usr/bin/env bash
# As conferências da CI (spec da FD-08), nos contêineres do Compose. Uso: ./scripts/ci.sh <chat-events|chat-api|web>
# Na máquina, use com o ambiente parado ou ocioso: o build do `web` reescreve o `.next` do servidor de desenvolvimento.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE="docker compose -f compose.yaml"

# Um contêiner descartável do serviço, com o comando no lugar do `pnpm install && tail` da imagem.
run() { $COMPOSE run --rm --no-deps -T -e CI=true "$1" sh -ec "$2"; }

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
  *)
    echo "uso: $0 <chat-events|chat-api|web>" >&2
    exit 2
    ;;
esac
