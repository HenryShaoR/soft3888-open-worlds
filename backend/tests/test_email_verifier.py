import os
import sys
import unittest


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import real_module_with_fake_redis


class EmailVerifierTest(unittest.TestCase):
    """Exercises the real key/TTL logic against an in-memory Redis stand-in."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.email_verifier")
        self.verifier = self._ctx.__enter__()
        self.redis = self.verifier.redis
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_create_code_returns_six_digits(self):
        code = self.verifier.create_code("alice@example.com")

        self.assertEqual(len(code), self.verifier.CODE_LENGTH)
        self.assertTrue(code.isdigit())

    def test_create_code_stores_code_in_redis_with_expiry(self):
        code = self.verifier.create_code("alice@example.com")
        key = self.verifier._key("alice@example.com")

        self.assertEqual(self.redis.get(key), code.encode("utf-8"))
        self.assertEqual(self.redis.ttl(key), self.verifier.CODE_EXPIRATION)

    def test_key_hashes_the_email_instead_of_storing_it(self):
        email = "alice@example.com"
        key = self.verifier._key(email)

        self.assertTrue(key.startswith("verify:"))
        self.assertNotIn(email, key)
        self.assertEqual(len(key), len("verify:register:") + 64)

    def test_key_is_case_and_whitespace_insensitive(self):
        self.assertEqual(
            self.verifier._key("  Alice@Example.COM "),
            self.verifier._key("alice@example.com"),
        )


class MultiStepReuseTest(unittest.TestCase):
    """A code survives use so a two-step form can present it twice."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.email_verifier")
        self.verifier = self._ctx.__enter__()
        self.redis = self.verifier.redis
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_gate_then_act_both_succeed(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email, "reset")

        # Step one gates the form, step two performs the reset
        self.assertTrue(self.verifier.check_code(email, code, "reset"))
        self.assertTrue(self.verifier.check_code(email, code, "reset"))

    def test_reuse_does_not_extend_the_lifetime(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        self.redis.advance(self.verifier.CODE_EXPIRATION - 1)
        self.assertTrue(self.verifier.check_code(email, code))

        # Verifying is not a heartbeat: the original TTL still runs out
        self.redis.advance(1)
        self.assertFalse(self.verifier.check_code(email, code))

    def test_wrong_guesses_still_lock_the_code_out(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)
        wrong = "000000" if code != "000000" else "111111"

        for _ in range(self.verifier.MAX_ATTEMPTS):
            self.assertFalse(self.verifier.check_code(email, wrong))

        self.assertFalse(self.verifier.check_code(email, code))
        self.assertEqual(self.redis.ttl(self.verifier._key(email)), -2)

    def test_a_correct_use_does_not_reset_the_failure_count(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)
        wrong = "000000" if code != "000000" else "111111"

        for _ in range(self.verifier.MAX_ATTEMPTS - 1):
            self.verifier.check_code(email, wrong)

        self.assertTrue(self.verifier.check_code(email, code))

        # The last wrong guess still trips the lockout
        self.assertFalse(self.verifier.check_code(email, wrong))
        self.assertFalse(self.verifier.check_code(email, code))


class PurposeIsolationTest(unittest.TestCase):
    """A code issued for one purpose must not work for another."""

    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.email_verifier")
        self.verifier = self._ctx.__enter__()
        self.redis = self.verifier.redis
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_key_carries_the_purpose(self):
        register_key = self.verifier._key("alice@example.com", "register")
        reset_key = self.verifier._key("alice@example.com", "reset")

        self.assertTrue(register_key.startswith("verify:register:"))
        self.assertTrue(reset_key.startswith("verify:reset:"))
        self.assertNotEqual(register_key, reset_key)

    def test_purpose_defaults_to_register(self):
        self.assertEqual(
            self.verifier._key("alice@example.com"),
            self.verifier._key("alice@example.com", "register"),
        )

    def test_a_signup_code_cannot_reset_a_password(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email, "register")

        self.assertFalse(self.verifier.check_code(email, code, "reset"))
        self.assertTrue(self.verifier.check_code(email, code, "register"))

    def test_a_reset_code_cannot_complete_a_signup(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email, "reset")

        self.assertFalse(self.verifier.check_code(email, code, "register"))
        self.assertTrue(self.verifier.check_code(email, code, "reset"))

    def test_both_purposes_can_hold_a_live_code_at_once(self):
        email = "alice@example.com"
        register_code = self.verifier.create_code(email, "register")
        reset_code = self.verifier.create_code(email, "reset")

        self.assertTrue(self.verifier.check_code(email, register_code, "register"))
        self.assertTrue(self.verifier.check_code(email, reset_code, "reset"))

    def test_cooldowns_are_tracked_per_purpose(self):
        email = "alice@example.com"

        self.assertTrue(self.verifier.start_cooldown(email, "register"))
        self.assertFalse(self.verifier.start_cooldown(email, "register"))
        # Requesting a reset code is not blocked by the signup cooldown
        self.assertTrue(self.verifier.start_cooldown(email, "reset"))
        self.assertEqual(
            self.verifier.cooldown_remaining(email, "reset"),
            self.verifier.SEND_COOLDOWN,
        )

    def test_attempt_lockout_is_scoped_to_one_purpose(self):
        email = "alice@example.com"
        self.verifier.create_code(email, "register")
        reset_code = self.verifier.create_code(email, "reset")

        for _ in range(self.verifier.MAX_ATTEMPTS + 1):
            self.verifier.check_code(email, "000000", "register")

        # Burning the signup attempts must not lock the reset code out
        self.assertTrue(self.verifier.check_code(email, reset_code, "reset"))

    def test_check_code_accepts_the_stored_code(self):
        code = self.verifier.create_code("alice@example.com")

        self.assertTrue(self.verifier.check_code("alice@example.com", code))

    def test_check_code_accepts_a_differently_cased_email(self):
        code = self.verifier.create_code("alice@example.com")

        self.assertTrue(self.verifier.check_code("ALICE@example.com", code))

    def test_check_code_rejects_a_wrong_code(self):
        code = self.verifier.create_code("alice@example.com")
        wrong = "000000" if code != "000000" else "111111"

        self.assertFalse(self.verifier.check_code("alice@example.com", wrong))

    def test_check_code_rejects_when_no_code_was_issued(self):
        self.assertFalse(self.verifier.check_code("nobody@example.com", "123456"))

    def test_code_stays_usable_until_it_expires(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        # A multi-step form checks the code once to advance and again to act
        self.assertTrue(self.verifier.check_code(email, code))
        self.assertTrue(self.verifier.check_code(email, code))
        self.assertEqual(
            self.redis.ttl(self.verifier._key(email)),
            self.verifier.CODE_EXPIRATION,
        )

    def test_a_correct_code_does_not_spend_the_attempt_budget(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        for _ in range(self.verifier.MAX_ATTEMPTS + 3):
            self.assertTrue(self.verifier.check_code(email, code))

        self.assertIsNone(
            self.redis.get(f"{self.verifier._key(email)}:attempts")
        )

    def test_code_expires_after_its_ttl(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        self.redis.advance(self.verifier.CODE_EXPIRATION)

        self.assertIsNone(self.redis.get(self.verifier._key(email)))
        self.assertFalse(self.verifier.check_code(email, code))

    def test_code_survives_just_before_its_ttl(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        self.redis.advance(self.verifier.CODE_EXPIRATION - 1)

        self.assertTrue(self.verifier.check_code(email, code))

    def test_check_code_locks_out_after_max_attempts(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)
        wrong = "000000" if code != "000000" else "111111"

        for _ in range(self.verifier.MAX_ATTEMPTS):
            self.assertFalse(self.verifier.check_code(email, wrong))

        # The code is discarded once the attempt budget is spent, so even the
        # correct value no longer works.
        self.assertFalse(self.verifier.check_code(email, code))
        self.assertEqual(self.redis.ttl(self.verifier._key(email)), -2)

    def test_creating_a_new_code_resets_the_attempt_counter(self):
        email = "alice@example.com"
        first = self.verifier.create_code(email)
        wrong = "000000" if first != "000000" else "111111"

        for _ in range(self.verifier.MAX_ATTEMPTS - 1):
            self.verifier.check_code(email, wrong)

        second = self.verifier.create_code(email)
        attempts_key = f"{self.verifier._key(email)}:attempts"
        self.assertIsNone(self.redis.get(attempts_key))
        self.assertTrue(self.verifier.check_code(email, second))

    def test_check_code_tolerates_surrounding_whitespace(self):
        email = "alice@example.com"
        code = self.verifier.create_code(email)

        self.assertTrue(self.verifier.check_code(email, f"  {code} "))

    def test_codes_are_scoped_per_email(self):
        alice_code = self.verifier.create_code("alice@example.com")
        self.verifier.create_code("bob@example.com")

        self.assertFalse(self.verifier.check_code("bob@example.com", alice_code))
        self.assertTrue(self.verifier.check_code("alice@example.com", alice_code))


class CooldownTest(unittest.TestCase):
    def setUp(self):
        self._ctx = real_module_with_fake_redis("utils.email_verifier")
        self.verifier = self._ctx.__enter__()
        self.redis = self.verifier.redis
        self.addCleanup(self._ctx.__exit__, None, None, None)

    def test_first_request_starts_the_cooldown(self):
        self.assertTrue(self.verifier.start_cooldown("alice@example.com"))
        self.assertEqual(
            self.verifier.cooldown_remaining("alice@example.com"),
            self.verifier.SEND_COOLDOWN,
        )

    def test_second_request_is_blocked(self):
        self.verifier.start_cooldown("alice@example.com")

        self.assertFalse(self.verifier.start_cooldown("alice@example.com"))

    def test_cooldown_lifts_once_it_expires(self):
        email = "alice@example.com"
        self.verifier.start_cooldown(email)

        self.redis.advance(self.verifier.SEND_COOLDOWN)

        self.assertEqual(self.verifier.cooldown_remaining(email), 0)
        self.assertTrue(self.verifier.start_cooldown(email))

    def test_cooldown_is_per_email(self):
        self.verifier.start_cooldown("alice@example.com")

        self.assertTrue(self.verifier.start_cooldown("bob@example.com"))

    def test_cooldown_remaining_is_zero_when_never_started(self):
        self.assertEqual(self.verifier.cooldown_remaining("nobody@example.com"), 0)


if __name__ == "__main__":
    unittest.main()
