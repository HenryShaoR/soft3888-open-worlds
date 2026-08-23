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


class HashSensitiveFieldsTest(unittest.TestCase):
    """The api_logs payload must never carry a credential in the clear."""

    def setUp(self):
        self.logger = import_real("utils.logger")

    def test_hashes_the_password_field(self):
        payload = {"email": "alice@example.com", "password": "Secret123"}

        hashed = self.logger.hash_sensitive_fields(payload)

        self.assertEqual(hashed["password"], hash_password("Secret123"))
        self.assertNotIn("Secret123", str(hashed))

    def test_hashes_the_verification_code(self):
        payload = {"email": "alice@example.com", "code": "123456"}

        hashed = self.logger.hash_sensitive_fields(payload)

        self.assertEqual(hashed["code"], hash_password("123456"))
        self.assertNotIn("123456", str(hashed))

    def test_hashes_a_reset_payload_end_to_end(self):
        payload = {
            "email": "alice@example.com",
            "code": "654321",
            "password": "Secret123",
        }

        hashed = self.logger.hash_sensitive_fields(payload)

        # Neither credential survives, but the address stays readable
        self.assertNotIn("654321", str(hashed))
        self.assertNotIn("Secret123", str(hashed))
        self.assertEqual(hashed["email"], "alice@example.com")

    def test_leaves_non_credential_fields_untouched(self):
        payload = {
            "email": "alice@example.com",
            "username": "alice",
            "purpose": "reset",
        }

        hashed = self.logger.hash_sensitive_fields(payload)

        self.assertEqual(hashed, payload)

    def test_does_not_mutate_the_original_payload(self):
        payload = {"password": "Secret123", "code": "123456"}

        self.logger.hash_sensitive_fields(payload)

        self.assertEqual(payload["password"], "Secret123")
        self.assertEqual(payload["code"], "123456")

    def test_passes_through_a_payload_without_credentials(self):
        payload = {"email": "alice@example.com"}

        self.assertEqual(self.logger.hash_sensitive_fields(payload), payload)

    def test_passes_through_non_dict_payloads(self):
        self.assertIsNone(self.logger.hash_sensitive_fields(None))
        self.assertEqual(self.logger.hash_sensitive_fields([1, 2]), [1, 2])
        self.assertEqual(self.logger.hash_sensitive_fields("raw"), "raw")

    def test_ignores_non_string_credentials(self):
        payload = {"password": None, "code": 123456}

        hashed = self.logger.hash_sensitive_fields(payload)

        self.assertIsNone(hashed["password"])
        self.assertEqual(hashed["code"], 123456)


class HashLongStringTest(unittest.TestCase):
    def setUp(self):
        self.hashing = import_real("utils.hashing")

    def test_format_structure(self):
        long_val = "A" * 150 + "B" * 150
        formatted = self.hashing.hash_long_string(long_val, preview_length=100)

        expected_hash = hashlib.sha256(long_val.encode("utf-8")).hexdigest()
        self.assertTrue(formatted.startswith(f"_hash:{expected_hash};"))
        self.assertEqual(formatted, f"_hash:{expected_hash};{'A' * 100}...{'B' * 100}")

    def test_handles_base64_data_url(self):
        data_url = "data:image/webp;base64," + "X" * 500
        formatted = self.hashing.hash_long_string(data_url, preview_length=100)

        expected_hash = hashlib.sha256(data_url.encode("utf-8")).hexdigest()
        self.assertEqual(formatted[:71], f"_hash:{expected_hash};")
        self.assertEqual(formatted[71:171], data_url[:100])
        self.assertEqual(formatted[171:174], "...")
        self.assertEqual(formatted[174:], data_url[-100:])


if __name__ == "__main__":
    unittest.main()

