import os
import psycopg
from psycopg.rows import dict_row


DATABASE_URL = "postgresql://tristcz:@host.docker.internal:5432/opendb"


def get_db_connection():
    return psycopg.connect(
        DATABASE_URL,
        row_factory=dict_row,
    )


def test_connection():
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute("SELECT version();")
                result = cursor.fetchone()

                print("Connected to PostgreSQL successfully.")
                print(result["version"])

    except Exception as e:
        print("Failed to connect to PostgreSQL:")
        print(e)


if __name__ == "__main__":
    test_connection()