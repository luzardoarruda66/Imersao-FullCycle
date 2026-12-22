"""O catálogo de agentes que o serviço registra na API do chat a cada subida (spec da F1-08, "Solução").

Acrescentar um agente é criar o subpacote em `agents/` e pôr a entrada dele na lista `CATALOG`.
"""

from agents_service.agents.assistente.catalog import CATALOG_ENTRY as ASSISTENTE
from agents_service.chat_api import CatalogEntry

CATALOG: list[CatalogEntry] = [ASSISTENTE]
