"""Comment version metadata, exercised without a database.

Comments are stamped with the world's latest approved version. These tests pin
that contract down by inspecting the statements the handlers emit and the rows
they serialise, in the same mock-based style as test_comments.py.
"""
import os
import sys
import unittest
from unittest.mock import patch

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)
from test_comments import FakeConnection, FakeRequest, comment_row, ownership
from util import auth_dependency_fakes

with auth_dependency_fakes():
    from endpoint import comments


class CommentVersionMetadataTest(unittest.IsolatedAsyncioTestCase):
    async def call(self, handler, request=None, rows=()):
        conn = FakeConnection(rows)
        with patch.object(comments.database, "get_db", return_value=conn), \
             patch.object(comments, "delete_cache_pattern"):
            result = await handler(request=request or FakeRequest())
        return result, conn

    async def test_create_uses_the_latest_approved_version_and_ignores_client_fields(self):
        request = FakeRequest(payload={"content": "Hello", "created_version": 9, "updated_version": 9})
        row = {**comment_row(), "created_version": 2, "created_version_name": "v2",
               "updated_version": 2, "updated_version_name": "v2"}
        result, conn = await self.call(comments.create_comment, request,
                                       [{"can_view": True}, {"comment_id": 15}, row])
        insert_sql, params = conn.cursor_instance.queries[1]
        self.assertIn("SELECT %s, %s, %s, %s, version, version FROM latest_version", insert_sql)
        self.assertIn("is_approved = TRUE", insert_sql)
        self.assertIn("ORDER BY version DESC", insert_sql)
        # Only path/body values are bound; version numbers always come from the CTE.
        self.assertEqual(params, (10, 10, 7, "Hello", None))
        self.assertEqual((result["comment"]["created_version"], result["comment"]["created_version_name"]), (2, "v2"))
        self.assertEqual((result["comment"]["updated_version"], result["comment"]["updated_version_name"]), (2, "v2"))

    async def test_edit_moves_only_the_updated_version(self):
        row = {**comment_row(), "updated_version": 2, "updated_version_name": "v2"}
        result, conn = await self.call(
            comments.edit_comment,
            FakeRequest(payload={"content": " Edited ", "created_version": 9}),
            [ownership(), {"comment_id": 15}, row],
        )
        update_sql, params = conn.cursor_instance.queries[1]
        self.assertNotIn("created_version", update_sql)
        self.assertIn("updated_version = latest_version.version", update_sql)
        self.assertIn("updated_at = CURRENT_TIMESTAMP", update_sql)
        # The version lookup is scoped to the comment's own world.
        self.assertEqual(params, (10, "Edited", 15))
        self.assertEqual(result["comment"]["created_version"], 1)
        self.assertEqual(result["comment"]["created_version_name"], "v1")
        self.assertEqual(result["comment"]["updated_version"], 2)

    async def test_version_lookup_is_limited_to_the_comments_world(self):
        _, conn = await self.call(comments.edit_comment, FakeRequest(payload={"content": "Edited"}),
                                  [ownership(), {"comment_id": 15}, comment_row()])
        edit_sql, _ = conn.cursor_instance.queries[1]
        self.assertIn("FROM versions WHERE world_id = %s AND is_approved = TRUE", edit_sql)

    async def test_replies_are_stamped_from_the_latest_version_not_the_parent(self):
        row = {**comment_row(17), "reply_to": 15, "created_version": 2,
               "created_version_name": "v2", "updated_version": 2, "updated_version_name": "v2"}
        result, conn = await self.call(
            comments.create_comment,
            FakeRequest(payload={"content": "Reply", "reply_to": 15}),
            [{"can_view": True}, {"world_id": 10}, {"comment_id": 17}, row],
        )
        insert_sql, params = conn.cursor_instance.queries[2]
        self.assertIn("version, version FROM latest_version", insert_sql)
        self.assertNotIn("FROM worlds_comments", insert_sql)
        self.assertEqual(params, (10, 10, 7, "Reply", 15))
        self.assertEqual(result["comment"]["created_version"], 2)

    async def test_feed_keeps_comments_whose_versions_were_deleted(self):
        row = {**comment_row(), "created_version": None, "created_version_name": None,
               "updated_version": None, "updated_version_name": None}
        result, conn = await self.call(comments.get_world_comments, rows=[{"can_view": True}, [row]])
        feed_sql = conn.cursor_instance.queries[1][0]
        self.assertIn("LEFT JOIN versions cv ON cv.version = c.created_version", feed_sql)
        self.assertIn("LEFT JOIN versions uv ON uv.version = c.updated_version", feed_sql)
        self.assertEqual(len(result["comments"]), 1)
        self.assertIsNone(result["comments"][0]["created_version"])
        self.assertIsNone(result["comments"][0]["created_version_name"])
        self.assertIsNone(result["comments"][0]["updated_version_name"])

    async def test_toggling_likes_never_touches_version_metadata_or_timestamps(self):
        for previous, count, liked in ((None, 1, True), ({"comment_id": 15}, 0, False)):
            row = {"like_count": count, "liked_by_current_user": liked}
            result, conn = await self.call(comments.toggle_comment_like, FakeRequest(comment_id="15"),
                                          [ownership(), {"can_view": True}, previous, row])
            self.assertEqual(result, row)
            queries = [query for query, _ in conn.cursor_instance.queries]
            self.assertFalse(any("updated_at" in query for query in queries))
            self.assertFalse(any("created_version" in query or "updated_version" in query for query in queries))
            self.assertFalse(any(query.lstrip().startswith("UPDATE") for query in queries))


if __name__ == "__main__":
    unittest.main()
