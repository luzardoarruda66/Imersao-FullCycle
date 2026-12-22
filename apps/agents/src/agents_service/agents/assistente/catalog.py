"""A entrada do `@assistente` no catálogo (spec da F1-08, "O agente da F1-08")."""

from agents_service.chat_api import CatalogEntry

CATALOG_ENTRY = CatalogEntry(
    id="assistente",
    nome="Assistente",
    usuario="assistente",
    descricao=(
        "Assistente de IA do workspace. Por enquanto, apresenta-se e diz o que faz; resumos, tarefas e dados de "
        "vendas chegam nas próximas versões."
    ),
)
