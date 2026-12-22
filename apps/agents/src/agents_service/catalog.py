"""O catálogo de agentes que o serviço registra na API do chat a cada subida (spec da F1-08, "Solução").

Acrescentar um agente é criar o subpacote em `agents/` e pôr as entradas dele em `CATALOG` e em `APP_BUILDERS`.
"""

from collections.abc import Callable

from google.adk.apps import App
from google.adk.models.base_llm import BaseLlm

from agents_service.agents.assistente.agent import build_app as build_assistente
from agents_service.agents.assistente.catalog import CATALOG_ENTRY as ASSISTENTE
from agents_service.chat_api import CatalogEntry

CATALOG: list[CatalogEntry] = [ASSISTENTE]

# O `App` de cada agente, por id do catálogo, montado com o modelo injetado.
APP_BUILDERS: dict[str, Callable[[BaseLlm], App]] = {ASSISTENTE.id: build_assistente}
