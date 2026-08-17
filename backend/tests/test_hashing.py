import hashlib
import os
import sys
import unittest


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import import_real


hashing = import_real("utils.hashing")
hash_password = hashing.hash_password


class HashPasswordTest(unittest.TestCase):
    def test_matches_the_sha256_digest_of_the_utf8_bytes(self):
        self.assertEqual(
            hash_password("Secret123"),
            hashlib.sha256(b"Secret123").hexdigest(),
        )

    def test_returns_64_hex_characters(self):
        digest = hash_password("Secret123")

        self.assertEqual(len(digest), 64)
        self.assertTrue(all(character in "0123456789abcdef" for character in digest))

    def test_is_deterministic(self):
        self.assertEqual(hash_password("Secret123"), hash_password("Secret123"))

    def test_is_case_sensitive(self):
        self.assertNotEqual(hash_password("Secret123"), hash_password("secret123"))

    def test_never_returns_the_plaintext(self):
        self.assertNotEqual(hash_password("Secret123"), "Secret123")

    def test_handles_non_ascii_passwords(self):
        self.assertEqual(
            hash_password("Paßwort123"),
            hashlib.sha256("Paßwort123".encode("utf-8")).hexdigest(),
        )


class HashPayloadPasswordsTest(unittest.TestCase):
    """The api_logs payload must never carry a plaintext password."""

    def setUp(self):
        self.logger = import_real("utils.logger")

    def test_hashes_the_password_field(self):
        payload = {"email": "alice@example.com", "password": "Secret123"}

        hashed = self.logger.hash_payload_passwords(payload)

        self.assertEqual(hashed["password"], hash_password("Secret123"))
        self.assertNotIn("Secret123", str(hashed))

    def test_leaves_other_fields_untouched(self):
        payload = {
            "email": "alice@example.com",
            "password": "Secret123",
            "code": "123456",
        }

        hashed = self.logger.hash_payload_passwords(payload)

        self.assertEqual(hashed["email"], "alice@example.com")
        self.assertEqual(hashed["code"], "123456")

    def test_does_not_mutate_the_original_payload(self):
        payload = {"password": "Secret123"}

        self.logger.hash_payload_passwords(payload)

        self.assertEqual(payload["password"], "Secret123")

    def test_passes_through_a_payload_without_a_password(self):
        payload = {"email": "alice@example.com"}

        self.assertEqual(self.logger.hash_payload_passwords(payload), payload)

    def test_passes_through_non_dict_payloads(self):
        self.assertIsNone(self.logger.hash_payload_passwords(None))
        self.assertEqual(self.logger.hash_payload_passwords([1, 2]), [1, 2])
        self.assertEqual(self.logger.hash_payload_passwords("raw"), "raw")

    def test_ignores_a_non_string_password(self):
        payload = {"password": None}

        self.assertIsNone(self.logger.hash_payload_passwords(payload)["password"])


if __name__ == "__main__":
    unittest.main()
