import fakeredis
import pytest
from redis.exceptions import ConnectionError as RedisConnectionError

from agents_service.rate_limit import REDIS_TIMEOUT_S, REQUESTS_PER_MINUTE, RateLimiter, create_redis

# 1_800_000_000 é múltiplo de 60: o começo de um minuto.
MINUTE_START = 1_800_000_000.0


async def test_conta_por_pessoa_e_minuto_com_expire_na_primeira_contagem() -> None:
    redis = fakeredis.FakeAsyncRedis()
    clock = [MINUTE_START + 15.4]
    limiter = RateLimiter(redis, now=lambda: clock[0])

    results = [await limiter.check("ana") for _ in range(11)]

    assert REQUESTS_PER_MINUTE == 10
    assert results[:10] == [None] * 10
    # 15 s já corridos do minuto: faltam 45.
    assert results[10] == 45
    key = f"pedidos:ana:{int(MINUTE_START) // 60}"
    assert await redis.get(key) == b"11"
    assert 0 < await redis.ttl(key) <= 60

    assert await limiter.check("bia") is None

    clock[0] = MINUTE_START + 59.9
    assert await limiter.check("ana") == 1
    clock[0] = MINUTE_START + 60
    assert await limiter.check("ana") is None


async def test_o_ttl_nao_renova_a_cada_contagem() -> None:
    redis = fakeredis.FakeAsyncRedis()
    limiter = RateLimiter(redis, now=lambda: MINUTE_START)
    key = f"pedidos:ana:{int(MINUTE_START) // 60}"

    await limiter.check("ana")
    await redis.expire(key, 30)
    await limiter.check("ana")

    assert await redis.ttl(key) <= 30


async def test_a_contagem_nunca_fica_sem_prazo(monkeypatch: pytest.MonkeyPatch) -> None:
    redis = fakeredis.FakeAsyncRedis()

    async def broken(*_: object, **__: object) -> None:
        raise RedisConnectionError("caiu depois do INCR")

    # Um comando à parte para o prazo poderia falhar sozinho: a contagem e o prazo saem juntos.
    monkeypatch.setattr(redis, "expire", broken)
    await RateLimiter(redis, now=lambda: MINUTE_START).check("ana")

    assert 0 < await redis.ttl(f"pedidos:ana:{int(MINUTE_START) // 60}") <= 60


async def test_o_cliente_do_redis_desiste_em_um_segundo() -> None:
    redis = create_redis("redis://redis:6379")
    try:
        kwargs = redis.connection_pool.connection_kwargs
        assert REDIS_TIMEOUT_S == 1
        assert kwargs["socket_timeout"] == 1
        assert kwargs["socket_connect_timeout"] == 1
    finally:
        await redis.aclose()
