#!/usr/bin/env bash
# Protege a `main` no GitHub (spec da FD-08): merge só por PR e com as cinco conferências verdes, inclusive para
# administradores, sem exigir revisão aprovada. Os nomes são os dos jobs de `.github/workflows/ci.yml`.
# Para desfazer: gh api -X DELETE repos/{owner}/{repo}/branches/main/protection
set -euo pipefail
# 15368 é o GitHub Actions: nenhum outro app satisfaz a conferência publicando um status de mesmo nome.
gh api -X PUT 'repos/{owner}/{repo}/branches/main/protection' --input - <<'JSON'
{
  "required_status_checks": {
    "strict": false,
    "checks": [
      { "context": "chat-events", "app_id": 15368 },
      { "context": "chat-api", "app_id": 15368 },
      { "context": "web", "app_id": 15368 },
      { "context": "agents", "app_id": 15368 },
      { "context": "navegador", "app_id": 15368 }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null
}
JSON
