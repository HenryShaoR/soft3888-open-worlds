import json
import os
from dotenv import load_dotenv
from psycopg.types.json import Jsonb
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

pool = ConnectionPool(
    conninfo=DATABASE_URL,
    min_size=1,
    max_size=10,
    open=True,
    # Replace connections closed by PostgreSQL or its proxy while idle before
    # handing them to an endpoint or the API logger.
    check=ConnectionPool.check_connection,
    kwargs={
        "row_factory": dict_row,
        "prepare_threshold": None,
    },
)

def to_jsonb(data: dict | list | str | int | float | bool) -> Jsonb:
    return Jsonb(json.loads(json.dumps(data, default=str)))


def get_db():
    return pool.connection()


def test_connection():
    try:
        with get_db() as conn:
            with conn.cursor() as cursor:
                cursor.execute("SELECT version();").fetchone()
                return True
    except Exception as e:
        print(e)
        return False
