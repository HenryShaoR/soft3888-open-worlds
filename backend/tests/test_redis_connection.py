import io
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import redis as redis_module


class RedisConnectionTest(unittest.TestCase):
    def test_connection_returns_ping_result(self):
        with patch.object(redis_module.redis, "ping", return_value=True) as ping:
            self.assertTrue(redis_module.test_connection())
        ping.assert_called_once_with()

    def test_connection_reports_redis_failures_and_returns_false(self):
        output = io.StringIO()
        with patch.object(redis_module.redis, "ping", side_effect=OSError("redis offline")), redirect_stdout(output):
            self.assertFalse(redis_module.test_connection())
        self.assertEqual(output.getvalue(), "redis offline\n")


if __name__ == "__main__":
    unittest.main()
