#!/usr/bin/env bash
# Roda os testes de navegador (Playwright) do `web`, no serviço `e2e` do Compose (LLD, seção 10).
# Pré-requisito: `docker compose -f compose.yaml up -d --build --wait`, com a `chat-api` e o `web` de pé
# (`pnpm start:dev` e `pnpm dev --hostname 0.0.0.0`) e as migrações aplicadas. O `agents` quem sobe é este script, com o
# modelo falso (`AGENTS_ENV=test` e `MODEL=teste/eco`); no fim, ele volta ao servidor de desenvolvimento.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE="docker compose -f compose.yaml"

# Repete a condição até valer, por no máximo 4 minutos.
wait_for() {
  local limit=$((SECONDS + 240))
  until eval "$2"; do
    if ((SECONDS > limit)); then echo "esgotou o tempo esperando $1" >&2; return 1; fi
    sleep 1
  done
}

# Espera a instalação da subida do contêiner (quando resta o `tail`): um servidor ligado no meio dela não sobe.
wait_install() {
  wait_for "a instalação em $1" "$COMPOSE top $1 | grep -v 'sh -c' | grep -q 'tail -f'"
}

# Reinicia o `agents`, o que encerra o servidor que estiver nele.
restart_agents() {
  $COMPOSE restart --timeout 2 agents
  wait_install agents
}

# Devolve o ambiente: religa a `chat-api`, se este script a parou, e troca o `agents` de teste pelo de desenvolvimento.
chat_api_stopped=false
agents_replaced=false
restore() {
  set +e # uma falha aqui não impede o resto nem troca o resultado da suíte
  if $chat_api_stopped; then
    $COMPOSE start chat-api >/dev/null && wait_install chat-api && $COMPOSE exec -d chat-api pnpm start:dev
  fi
  if $agents_replaced; then
    # Sem `apps/agents/.env` (na CI), este servidor não sobe por falta do `MODEL`, e nada depende dele.
    restart_agents && $COMPOSE exec -d agents uv run uvicorn agents_service.main:app --reload --host 0.0.0.0 --port 3002
  fi
}
trap restore EXIT

# Uma conta por cenário que muda estado, com a senha gerada pelo comando `contas` (mostrada uma vez só).
accounts='{'
for name in perfil link abas sair senha canais-a canais-b canais-c teclado tempo-a tempo-b agentes-admin agentes-membro; do
  email="e2e-${name}@fullcycle.dev"
  out=$($COMPOSE exec -T chat-api pnpm contas redefinir-senha "$email" 2>&1 || true)
  if ! grep -q "Senha (mostrada" <<<"$out"; then
    out=$($COMPOSE exec -T chat-api pnpm contas criar "$email" "e2e-${name}" "E2E $name")
  fi
  password=$(sed -n 's/.*Senha (mostrada uma vez só): //p' <<<"$out" | head -n1)
  accounts+="\"$name\":{\"email\":\"$email\",\"password\":\"$password\"},"
done
accounts="${accounts%,}}"
# Só o administrador conecta e desconecta agentes; dar o papel a quem já o tem não muda nada.
$COMPOSE exec -T chat-api pnpm contas dar-admin e2e-agentes-admin@fullcycle.dev

# O `-e` vale sobre o `env_file`: o `.env` local, com o modelo real, não entra. O `/health` só dá 200 com o catálogo
# registrado na `chat-api`.
mkdir -p .ci-logs && chmod a+rwx .ci-logs
agents_replaced=true
restart_agents
$COMPOSE exec -d -e AGENTS_ENV=test -e MODEL=teste/eco agents \
  sh -c 'uv run uvicorn agents_service.main:app --host 0.0.0.0 --port 3002 > /workspace/.ci-logs/agents.log 2>&1'
if ! wait_for "o agents responder" 'curl -sf -o /dev/null http://localhost:3002/health'; then
  tail -n 50 .ci-logs/agents.log >&2 || true
  exit 1
fi

$COMPOSE --profile e2e run --rm -e E2E_ACCOUNTS="$accounts" e2e npx playwright test --project=principal "$@"

# A `chat-api` parada prova a porta "Erro de sessão". Com um filtro (`./scripts/e2e.sh agentes`), pode não haver teste aqui; sem filtro, a
# falta dele é erro.
allow_empty=()
if (($#)); then allow_empty=(--pass-with-no-tests); fi
chat_api_stopped=true
$COMPOSE stop chat-api
$COMPOSE --profile e2e run --rm -e E2E_ACCOUNTS="$accounts" e2e npx playwright test --project=api-parada "${allow_empty[@]}" "$@"
