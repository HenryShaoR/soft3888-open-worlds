import os

from redis import Redis


redis = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379/0"))

def test_connection():
    try:
        return redis.ping()
    except Exception as e:
        print(e)
        return False
