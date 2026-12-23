"""Limite de pedidos por pessoa, em janela fixa de um minuto no Redis (LLD, "Contadores (Redis)")."""

import time
from collections.abc import Callable

from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff

REQUESTS_PER_MINUTE = 10
# Na conexão e em cada comando, para o 503 chegar ao BFF dentro dos 3 s do disparo.
REDIS_TIMEOUT_S = 1.0
WINDOW_S = 60


class RateLimiter:
    def __init__(self, redis: Redis, now: Callable[[], float] = time.time) -> None:
        self._redis = redis
        self._now = now

    async def check(self, person_id: str) -> int | None:
        """Conta o pedido; devolve `None` quando permitido, senão os segundos até o fim do minuto (1 a 60).

        O pedido negado também conta. Levanta o erro do Redis quando ele está fora.
        """
        now = int(self._now())
        key = f"pedidos:{person_id}:{now // WINDOW_S}"
        # Numa transação só, para a contagem nunca ficar sem prazo: o `SET NX` cria a chave com ele; o `INCR` o mantém.
        async with self._redis.pipeline(transaction=True) as pipe:
            pipe.set(key, 0, ex=WINDOW_S, nx=True)
            pipe.incr(key)
            _, count = await pipe.execute()
        if count > REQUESTS_PER_MINUTE:
            return WINDOW_S - now % WINDOW_S
        return None


def create_redis(url: str) -> Redis:
    return Redis.from_url(
        url,
        socket_timeout=REDIS_TIMEOUT_S,
        socket_connect_timeout=REDIS_TIMEOUT_S,
        retry=Retry(NoBackoff(), 0),
    )
