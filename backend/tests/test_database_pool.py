"""Exercise stale-connection recovery without opening a database connection."""

import importlib.util
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from psycopg import OperationalError
from psycopg_pool import ConnectionPool


class DatabasePoolTest(unittest.TestCase):
    def test_health_probe_queries_database_and_returns_true(self):
        conn = self.connection()
        with patch.object(self.database, "get_db", return_value=conn):
            self.assertTrue(self.database.test_connection())
        conn.cursor.return_value.__enter__.return_value.execute.assert_called_once_with("SELECT version();")

    def test_health_probe_returns_false_on_connection_failure(self):
        with patch.object(self.database, "get_db", side_effect=OperationalError("offline")), patch("builtins.print"):
            self.assertFalse(self.database.test_connection())

    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "database/database.py"
        spec = importlib.util.spec_from_file_location("_database_pool_test", path)
        self.database = importlib.util.module_from_spec(spec)

        # Retain the application's actual pool configuration and real checkout
        # logic, while preventing worker threads from opening network sockets.
        def create_pool(**kwargs):
            return ConnectionPool(**{**kwargs, "open": False, "min_size": 0})

        with patch("psycopg_pool.ConnectionPool", side_effect=create_pool) as factory:
            factory.check_connection = ConnectionPool.check_connection
            spec.loader.exec_module(self.database)

        self.pool = self.database.pool
        self.addCleanup(self.pool.close)
        check_open = patch.object(self.pool, "_check_open_getconn")
        check_open.start()
        self.addCleanup(check_open.stop)

    def connection(self, *, stale=False):
        conn = MagicMock()
        conn.autocommit = False
        conn.__enter__.return_value = conn
        conn.__exit__.return_value = False
        if stale:
            conn.execute.side_effect = OperationalError(
                "consuming input failed: SSL error: unexpected eof while reading"
            )
        return conn

    def test_stale_connection_is_replaced_before_unread_count_query(self):
        stale = self.connection(stale=True)
        healthy = self.connection()
        cursor = healthy.cursor.return_value.__enter__.return_value
        cursor.fetchone.return_value = {"count": 3}

        with patch.object(self.pool, "_getconn_unchecked", side_effect=[stale, healthy]), \
                patch.object(self.pool, "_putconn") as discard, \
                patch.object(self.pool, "putconn") as release:
            with self.database.get_db() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        "SELECT COUNT(*) AS count FROM notifications WHERE user_id = %s AND is_read = FALSE",
                        (1,),
                    )
                    result = cursor.fetchone()

        self.assertEqual(result, {"count": 3})
        stale.execute.assert_called_once_with("")
        stale.cursor.assert_not_called()
        discard.assert_called_once_with(stale, from_getconn=True)
        healthy.execute.assert_called_once_with("")
        release.assert_called_once_with(healthy)

    def test_healthy_checkout_preserves_transaction_mode(self):
        healthy = self.connection()
        with patch.object(self.pool, "_getconn_unchecked", return_value=healthy), \
                patch.object(self.pool, "putconn"):
            with self.database.get_db() as conn:
                self.assertIs(conn, healthy)
                self.assertFalse(conn.autocommit)
        healthy.execute.assert_called_once_with("")

    def test_error_during_application_query_is_not_retried(self):
        healthy = self.connection()
        failure = OperationalError("connection lost during transaction")
        cursor = healthy.cursor.return_value.__enter__.return_value
        cursor.execute.side_effect = failure

        with patch.object(self.pool, "_getconn_unchecked", return_value=healthy) as acquire, \
                patch.object(self.pool, "putconn") as release:
            with self.assertRaises(OperationalError) as caught:
                with self.database.get_db() as conn:
                    with conn.cursor() as cursor:
                        cursor.execute("UPDATE notifications SET is_read = TRUE WHERE notification_id = %s", (1,))

        self.assertIs(caught.exception, failure)
        acquire.assert_called_once()
        cursor.execute.assert_called_once()
        release.assert_called_once_with(healthy)


if __name__ == "__main__":
    unittest.main()
