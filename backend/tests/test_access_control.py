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

    def test_world_access_control_functions_defined(self):
        self.assertIn("FUNCTION can_view_world(p_world_id BIGINT, p_user_id BIGINT)", self.schema_sql)
        self.assertIn("FUNCTION can_edit_world(p_world_id BIGINT, p_user_id BIGINT)", self.schema_sql)
        self.assertIn("FUNCTION can_delete_world(p_world_id BIGINT, p_user_id BIGINT)", self.schema_sql)

    def test_entity_access_control_functions_defined(self):
        self.assertIn("FUNCTION can_view_entity(p_entity_id BIGINT, p_user_id BIGINT)", self.schema_sql)
        self.assertIn("FUNCTION can_edit_entity(p_entity_id BIGINT, p_user_id BIGINT)", self.schema_sql)
        self.assertIn("FUNCTION can_delete_entity(p_entity_id BIGINT, p_user_id BIGINT)", self.schema_sql)

    def test_can_delete_entity_logic_checks_creator_and_collaborator(self):
        # Must check world creator OR entity creator while still in worlds_collaborators
        self.assertIn("worlds_collaborators", self.schema_sql)
        self.assertIn("w.creator_id = p_user_id", self.schema_sql)
        self.assertIn("e.creator_id = p_user_id", self.schema_sql)

    def test_entities_table_has_creator_id(self):
        self.assertIn("creator_id      BIGINT          REFERENCES users(user_id)", self.schema_sql)
        self.assertIn("idx_entities_creator_id ON entities(creator_id)", self.schema_sql)

    def test_can_edit_world_allows_owner_and_collaborators(self):
        self.assertIn("w.creator_id = p_user_id", self.schema_sql)
        self.assertIn("SELECT 1 FROM worlds_collaborators wc", self.schema_sql)

    def test_can_delete_world_owner_only(self):
        # Extract can_delete_world definition
        start = self.schema_sql.find("FUNCTION can_delete_world")
        end = self.schema_sql.find("FUNCTION can_view_entity", start)
        func_sql = self.schema_sql[start:end]
        self.assertIn("w.creator_id = p_user_id", func_sql)
        self.assertNotIn("worlds_collaborators", func_sql)
        self.assertNotIn("worlds_viewers", func_sql)

