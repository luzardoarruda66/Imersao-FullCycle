"""Variáveis de ambiente do Serviço de agentes, validadas na subida (LLD, "Valores, configuração e ambiente")."""

from functools import lru_cache

from pydantic import AnyHttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    chat_api_url: AnyHttpUrl


@lru_cache
def get_settings() -> Settings:
    # Os valores vêm do ambiente; o pydantic-settings preenche os campos obrigatórios.
    return Settings()  # type: ignore[call-arg]
