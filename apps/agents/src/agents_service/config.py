"""Variáveis de ambiente do Serviço de agentes, validadas na subida (LLD, "Valores, configuração e ambiente").

O `.env` local não é lido aqui: no Compose, ele entra pelo `env_file` do serviço.
"""

from functools import lru_cache
from typing import Literal, Self

from pydantic import AnyHttpUrl, Field, RedisDsn, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# O modelo falso, que responde sem chamar provedor: só nos testes (spec da F1-08, "Configuração e ambiente").
FAKE_MODEL = "teste/eco"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    chat_api_url: AnyHttpUrl
    redis_url: RedisDsn
    # String do LiteLLM, como `gemini/<modelo>`.
    model: str = Field(min_length=1)
    model_api_key: SecretStr | None = None
    service_token: SecretStr = Field(min_length=32)
    bot_token: SecretStr = Field(min_length=32)
    agents_env: Literal["development", "test", "production"]

    @model_validator(mode="after")
    def _check_model(self) -> Self:
        if self.model == FAKE_MODEL:
            if self.agents_env != "test":
                raise ValueError(f"MODEL={FAKE_MODEL} só vale com AGENTS_ENV=test")
        elif self.model_api_key is None or not self.model_api_key.get_secret_value():
            raise ValueError("MODEL_API_KEY é obrigatória com um modelo real")
        return self


@lru_cache
def get_settings() -> Settings:
    # Os valores vêm do ambiente; o pydantic-settings preenche os campos obrigatórios.
    return Settings()  # type: ignore[call-arg]
