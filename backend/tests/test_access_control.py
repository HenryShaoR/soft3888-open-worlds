import os
import sys
import unittest

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)


class AccessControlSchemaTest(unittest.TestCase):
    def setUp(self):
        schema_path = os.path.join(TESTS_DIR, "..", "database", "schema.sql")
        with open(schema_path, "r", encoding="utf-8") as f:
            self.schema_sql = f.read()

    # ------------------------------------------------------------------
    # Views
    # ------------------------------------------------------------------

    def test_latest_worlds_view_defined(self):
        self.assertIn("VIEW latest_worlds", self.schema_sql)

    def test_latest_entities_view_defined(self):
        self.assertIn("VIEW latest_entities", self.schema_sql)

    def test_latest_relations_view_defined(self):
        self.assertIn("VIEW latest_relations", self.schema_sql)

    # ------------------------------------------------------------------
    # Unified access-control functions
    # ------------------------------------------------------------------

    def test_check_world_access_function_defined(self):
        self.assertIn(
            "FUNCTION check_world_access",
            self.schema_sql,
        )
        # Must accept three parameters: world_id, user_id, action
        self.assertIn("p_world_id BIGINT", self.schema_sql)
        self.assertIn("p_user_id  BIGINT", self.schema_sql)
        self.assertIn("p_action   TEXT", self.schema_sql)

    def test_check_entity_access_function_defined(self):
        self.assertIn(
            "FUNCTION check_entity_access",
            self.schema_sql,
        )
        self.assertIn("p_entity_id BIGINT", self.schema_sql)

    def test_check_world_access_handles_view_edit_delete(self):
        # All three action branches must appear inside the function body
        func_start = self.schema_sql.find("FUNCTION check_world_access")
        func_body = self.schema_sql[func_start:]
        self.assertIn("WHEN 'view'", func_body)
        self.assertIn("WHEN 'edit'", func_body)
        self.assertIn("WHEN 'delete'", func_body)

    def test_check_entity_access_handles_view_edit_delete(self):
        func_start = self.schema_sql.find("FUNCTION check_entity_access")
        func_body = self.schema_sql[func_start:]
        self.assertIn("WHEN 'view'", func_body)
        self.assertIn("WHEN 'edit'", func_body)
        self.assertIn("WHEN 'delete'", func_body)

    def test_check_world_access_edit_allows_owner_and_collaborators(self):
        self.assertIn("w.creator_id = p_user_id", self.schema_sql)
        self.assertIn("SELECT 1 FROM worlds_collaborators wc", self.schema_sql)

    def test_check_world_access_delete_owner_only(self):
        # Extract check_world_access definition
        start = self.schema_sql.find("FUNCTION check_world_access")
        end = self.schema_sql.find("FUNCTION check_entity_access", start)
        func_sql = self.schema_sql[start:end]
        # The delete branch only checks creator_id (no collaborators/viewers)
        delete_start = func_sql.find("WHEN 'delete'")
        delete_end = func_sql.find("WHEN 'edit'", delete_start)
        delete_branch = func_sql[delete_start:delete_end]
        self.assertIn("w.creator_id = p_user_id", delete_branch)
        self.assertNotIn("worlds_collaborators", delete_branch)
        self.assertNotIn("worlds_viewers", delete_branch)

    def test_check_entity_access_delete_checks_creator_and_collaborator(self):
        # Must check world creator OR entity creator while still in worlds_collaborators
        self.assertIn("worlds_collaborators", self.schema_sql)
        self.assertIn("w.creator_id = p_user_id", self.schema_sql)
        self.assertIn("e.creator_id = p_user_id", self.schema_sql)

    def test_entities_table_has_creator_id(self):
        self.assertIn("creator_id      BIGINT          REFERENCES users(user_id)", self.schema_sql)
        self.assertIn("idx_entities_creator_id ON entities(creator_id)", self.schema_sql)

    def test_legacy_functions_removed(self):
        # Ensure the old standalone functions no longer appear as top-level definitions
        for name in (
            "FUNCTION can_view_world(p_world_id",
            "FUNCTION can_edit_world(p_world_id",
            "FUNCTION can_delete_world(p_world_id",
            "FUNCTION can_view_entity(p_entity_id",
            "FUNCTION can_edit_entity(p_entity_id",
            "FUNCTION can_delete_entity(p_entity_id",
        ):
            self.assertNotIn(name, self.schema_sql)
