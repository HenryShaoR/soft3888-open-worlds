import os
import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

pool = ConnectionPool(
    conninfo=DATABASE_URL,
    min_size=1,
    max_size=10,
    open=True,
    kwargs={
        "row_factory": dict_row,
    },
)


def get_db():
    return pool.connection()



def test_connection():
    try:
        with get_db() as conn:
            with conn.cursor() as cursor:
                cursor.execute("SELECT version();")
                result = cursor.fetchone()

                print("Connected to PostgreSQL successfully.")
                print(result["version"])

    except Exception as e:
        print("Failed to connect to PostgreSQL:")
        raise e


# if __name__ == "__main__":
#     test_connection()
