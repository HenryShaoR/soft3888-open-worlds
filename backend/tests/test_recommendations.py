import json
import os
import sys
import unittest
from types import SimpleNamespace
from typing import Any

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import recommendations


class FakeRequest:
    def __init__(
        self,
        user_id: int = 1,
        query_params: dict[str, str] | None = None,
        path_params: dict[str, Any] | None = None,
    ):
        self.method = "GET"
        self.url = "http://testserver/recommendations"
        self.client = SimpleNamespace(host="127.0.0.1")
        self.state = SimpleNamespace(user_id=user_id, username="tester")
        self.query_params = query_params or {}
        self.path_params = path_params or {}

    async def json(self) -> dict[str, Any]:
        return {}

    async def body(self) -> bytes:
        return b""


class FakeCursor:
    def __init__(self, results: list[Any] | None = None):
        self.results = list(results) if results is not None else []
        self.queries: list[tuple[str, tuple[Any, ...] | None]] = []

    def execute(self, query: Any, params: tuple[Any, ...] | None = None) -> None:
        self.queries.append((" ".join(str(query).split()), params))

    def fetchone(self) -> Any:
        return self.results.pop(0) if self.results else None

    def fetchall(self) -> list[Any]:
        return self.results.pop(0) if self.results else []

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


class FakeConnection:
    def __init__(self, cursor: FakeCursor):
        self.cursor_instance = cursor

    def cursor(self) -> FakeCursor:
        return self.cursor_instance

    def commit(self) -> None:
        pass

    def __enter__(self) -> "FakeConnection":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        pass


def run(coro):
    import asyncio

    return asyncio.run(coro)


class TrendingTest(unittest.IsolatedAsyncioTestCase):
    async def _call(self, query_params=None, results=None, user_id=1):
        cursor = FakeCursor(results if results is not None else [[]])
        connection = FakeConnection(cursor)
        recommendations.database.get_db = lambda: connection

        response = await recommendations.trending_worlds(
            request=FakeRequest(user_id=user_id, query_params=query_params or {})
        )
        return SimpleNamespace(response=response, cursor=cursor)

    async def test_returns_the_worlds_the_database_gives_back(self):
        rows = [{"world_id": 1, "name": "Aster", "score": 9.4}]
        result = await self._call(results=[rows])

        self.assertEqual(result.response, {"worlds": rows})

    async def test_defaults_to_ten_results_from_the_start(self):
        result = await self._call()

        _, params = result.cursor.queries[0]
        self.assertEqual(params[-2:], (recommendations.DEFAULT_TRENDING_LIMIT, 0))

    async def test_limit_and_offset_are_passed_through(self):
        result = await self._call(query_params={"limit": "5", "offset": "20"})

        _, params = result.cursor.queries[0]
        self.assertEqual(params[-2:], (5, 20))

    async def test_limit_is_capped(self):
        result = await self._call(query_params={"limit": "9999"})

        _, params = result.cursor.queries[0]
        self.assertEqual(params[-2], recommendations.MAX_LIMIT)

    async def test_rejects_a_non_numeric_limit(self):
        result = await self._call(query_params={"limit": "many"})

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_rejects_a_zero_or_negative_limit(self):
        for value in ("0", "-3"):
            with self.subTest(limit=value):
                result = await self._call(query_params={"limit": value})
                self.assertEqual(result.response.status_code, 400)

    async def test_rejects_a_negative_offset(self):
        result = await self._call(query_params={"offset": "-1"})

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_private_worlds_are_filtered_for_the_caller(self):
        result = await self._call(user_id=42)

        query, params = result.cursor.queries[0]
        self.assertIn("can_view(w.world_id, %s)", query)
        self.assertEqual(params[0], 42)

    async def test_ranking_favours_engagement_over_raw_views(self):
        query, _ = (await self._call()).cursor.queries[0]

        self.assertIn(f"LN(1 + w.views) * {recommendations.VIEW_WEIGHT}", query)
        self.assertIn(f"likes.count * {recommendations.LIKE_WEIGHT}", query)
        self.assertIn(f"comments.count * {recommendations.COMMENT_WEIGHT}", query)
        self.assertGreater(recommendations.COMMENT_WEIGHT, recommendations.LIKE_WEIGHT)
        self.assertGreater(recommendations.LIKE_WEIGHT, recommendations.VIEW_WEIGHT)

    async def test_views_are_log_damped_so_they_cannot_swamp_engagement(self):
        """Views are cheap and unbounded; a linear term lets a high-traffic,
        zero-engagement world outrank one people actually reacted to."""
        query, _ = (await self._call()).cursor.queries[0]

        self.assertIn("LN(1 + w.views)", query)
        self.assertNotIn("w.views *", query.replace("LN(1 + w.views) *", ""))

    async def test_ranking_decays_with_age(self):
        query, _ = (await self._call()).cursor.queries[0]

        self.assertIn("NOW() - w.created_at", query)
        self.assertIn("POWER", query)
        self.assertGreater(recommendations.GRAVITY, 1)

    async def test_counts_come_from_lateral_joins_not_a_shared_join(self):
        """A plain join on both likes and comments would multiply the rows."""
        query, _ = (await self._call()).cursor.queries[0]

        self.assertIn("FROM worlds_likes wl WHERE wl.world_id = w.world_id ) likes", query)
        self.assertIn("FROM worlds_comments wc WHERE wc.world_id = w.world_id ) comments", query)

    async def test_content_comes_from_the_latest_version(self):
        """Names and tags live in worlds_blobs now, one row per version."""
        query, _ = (await self._call()).cursor.queries[0]

        self.assertIn("FROM versions v", query)
        self.assertIn("ORDER BY v.version DESC", query)
        self.assertIn("FROM worlds_blobs wb", query)
        self.assertIn("wb.version <= v.version", query)


class SimilarTest(unittest.IsolatedAsyncioTestCase):
    async def _call(self, world_id="7", query_params=None, results=None, user_id=1):
        cursor = FakeCursor(results if results is not None else [None])
        connection = FakeConnection(cursor)
        recommendations.database.get_db = lambda: connection

        response = await recommendations.similar_worlds(
            request=FakeRequest(
                user_id=user_id,
                query_params=query_params or {},
                path_params={"world_id": world_id},
            )
        )
        return SimpleNamespace(response=response, cursor=cursor)

    async def test_rejects_a_non_numeric_world_id(self):
        result = await self._call(world_id="abc")

        self.assertEqual(result.response.status_code, 400)
        self.assertEqual(result.cursor.queries, [])

    async def test_unknown_or_invisible_world_is_a_404(self):
        result = await self._call(results=[None])

        self.assertEqual(result.response.status_code, 404)
        self.assertEqual(len(result.cursor.queries), 1)

    async def test_source_world_lookup_respects_visibility(self):
        result = await self._call(results=[None], user_id=9)

        query, params = result.cursor.queries[0]
        self.assertIn("can_view(w.world_id, %s)", query)
        self.assertEqual(params, (7, 9))

    async def test_returns_matches_for_a_visible_world(self):
        rows = [{"world_id": 2, "name": "Neon", "similarity": 3}]
        result = await self._call(
            results=[{"genre": "Cyberpunk", "tags": ["noir", "city"]}, rows]
        )

        self.assertEqual(result.response, {"worlds": rows})

    async def test_source_genre_and_tags_drive_the_scoring(self):
        result = await self._call(
            results=[{"genre": "Cyberpunk", "tags": ["noir", "city"]}, []]
        )

        _, params = result.cursor.queries[1]
        self.assertIn("Cyberpunk", params)
        self.assertIn(json.dumps(["noir", "city"]), params)

    async def test_tags_stored_as_a_json_string_are_handled(self):
        result = await self._call(
            results=[{"genre": "", "tags": '["noir"]'}, []]
        )

        _, params = result.cursor.queries[1]
        self.assertIn(json.dumps(["noir"]), params)

    async def test_missing_tags_do_not_crash(self):
        result = await self._call(results=[{"genre": None, "tags": None}, []])

        self.assertEqual(result.response, {"worlds": []})
        _, params = result.cursor.queries[1]
        self.assertIn("[]", params)

    async def test_the_source_world_is_excluded_from_its_own_results(self):
        result = await self._call(
            results=[{"genre": "Cyberpunk", "tags": []}, []]
        )

        query, params = result.cursor.queries[1]
        self.assertIn("w.world_id <> %s", query)
        self.assertIn(7, params)

    async def test_unrelated_worlds_are_not_returned(self):
        result = await self._call(
            results=[{"genre": "Cyberpunk", "tags": []}, []]
        )

        query, _ = result.cursor.queries[1]
        self.assertIn(") > 0", query)

    async def test_an_empty_genre_never_scores_a_match(self):
        result = await self._call(results=[{"genre": "", "tags": []}, []])

        query, _ = result.cursor.queries[1]
        self.assertIn("WHEN %s <> '' AND wb.genre = %s", query)

    async def test_similar_results_respect_visibility_too(self):
        result = await self._call(
            results=[{"genre": "Cyberpunk", "tags": []}, []], user_id=9
        )

        query, params = result.cursor.queries[1]
        self.assertIn("can_view(w.world_id, %s)", query)
        self.assertEqual(params.count(9), 1)

    async def test_limit_defaults_and_caps(self):
        default = await self._call(results=[{"genre": "a", "tags": []}, []])
        self.assertEqual(
            default.cursor.queries[1][1][-1], recommendations.DEFAULT_SIMILAR_LIMIT
        )

        capped = await self._call(
            query_params={"limit": "9999"},
            results=[{"genre": "a", "tags": []}, []],
        )
        self.assertEqual(capped.cursor.queries[1][1][-1], recommendations.MAX_LIMIT)


if __name__ == "__main__":
    unittest.main()
