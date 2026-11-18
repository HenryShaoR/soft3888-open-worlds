"""Tests for utils.email.

Every test patches ``smtplib.SMTP``, so no socket is ever opened and no message
can reach a real inbox.
"""

import os
import sys
import unittest
from unittest.mock import MagicMock, patch


TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
if TESTS_DIR not in sys.path:
    sys.path.insert(0, TESTS_DIR)

from util import import_real


email_module = import_real("utils.email")
GmailEmail = email_module.GmailEmail
ResendEmail = email_module.ResendEmail
EmailConfigError = email_module.EmailConfigError
email_templates = import_real("utils.email_templates")
access_shared_email = email_templates.access_shared_email
access_revoked_email = email_templates.access_revoked_email


FULL_ENV = {
    "GMAIL_SMTP_HOST": "smtp.example.com",
    "GMAIL_SMTP_PORT": "2525",
    "GMAIL_USERNAME": "sender@example.com",
    "GMAIL_APP_PASSWORD": "app-password",
    "GMAIL_FROM_EMAIL": "OpenWorld <sender@example.com>",
}

MINIMAL_ENV = {
    "GMAIL_USERNAME": "sender@example.com",
    "GMAIL_APP_PASSWORD": "app-password",
}


def make_client() -> GmailEmail:
    return GmailEmail(
        smtp_host="smtp.example.com",
        smtp_port=2525,
        smtp_username="sender@example.com",
        smtp_password="app-password",
        from_email="OpenWorld <sender@example.com>",
    )


class GmailEmailFromEnvTest(unittest.TestCase):
    def test_reads_every_value_from_the_environment(self):
        with patch.dict(os.environ, FULL_ENV, clear=True):
            client = GmailEmail.from_env()

        self.assertEqual(client.smtp_host, "smtp.example.com")
        self.assertEqual(client.smtp_port, 2525)
        self.assertEqual(client.smtp_username, "sender@example.com")
        self.assertEqual(client.smtp_password, "app-password")
        self.assertEqual(client.from_email, "OpenWorld <sender@example.com>")

    def test_falls_back_to_gmail_defaults(self):
        with patch.dict(os.environ, MINIMAL_ENV, clear=True):
            client = GmailEmail.from_env()

        self.assertEqual(client.smtp_host, "smtp.gmail.com")
        self.assertEqual(client.smtp_port, 587)
        self.assertEqual(client.from_email, "sender@example.com")

    def test_raises_when_username_is_missing(self):
        env = {"GMAIL_APP_PASSWORD": "app-password"}

        with patch.dict(os.environ, env, clear=True):
            with self.assertRaises(EmailConfigError) as ctx:
                GmailEmail.from_env()

        self.assertIn("GMAIL_USERNAME", str(ctx.exception))

    def test_raises_when_password_is_missing(self):
        env = {"GMAIL_USERNAME": "sender@example.com"}

        with patch.dict(os.environ, env, clear=True):
            with self.assertRaises(EmailConfigError) as ctx:
                GmailEmail.from_env()

        self.assertIn("GMAIL_APP_PASSWORD", str(ctx.exception))

    def test_raises_when_username_is_blank(self):
        env = dict(MINIMAL_ENV, GMAIL_USERNAME="")

        with patch.dict(os.environ, env, clear=True):
            with self.assertRaises(EmailConfigError):
                GmailEmail.from_env()


class BuildMessageTest(unittest.TestCase):
    def test_sets_headers_and_plain_body(self):
        message = make_client()._build_message(
            "rider@example.com",
            "Your code",
            "Your verification code is 123456.",
        )

        self.assertEqual(message["From"], "OpenWorld <sender@example.com>")
        self.assertEqual(message["To"], "rider@example.com")
        self.assertEqual(message["Subject"], "Your code")
        self.assertEqual(message.get_content_type(), "text/plain")
        self.assertIn("123456", message.get_content())

    def test_html_body_produces_a_multipart_alternative(self):
        message = make_client()._build_message(
            "rider@example.com",
            "Your code",
            "Your verification code is 123456.",
            html_body="<p>Your verification code is <b>123456</b>.</p>",
        )

        self.assertEqual(message.get_content_type(), "multipart/alternative")

        subtypes = [part.get_content_subtype() for part in message.iter_parts()]
        self.assertEqual(subtypes, ["plain", "html"])

        # The plain-text alternative is kept for clients that cannot render HTML.
        plain, html = message.iter_parts()
        self.assertIn("123456", plain.get_content())
        self.assertIn("<b>123456</b>", html.get_content())

    def test_inline_images_attach_to_the_html_alternative(self):
        message = make_client()._build_message(
            "rider@example.com",
            "Your code",
            "Your verification code is 123456.",
            html_body='<img src="cid:logo"><p>123456</p>',
            inline_images={"logo": b"\x89PNG fake bytes"},
        )

        plain, related = message.iter_parts()
        self.assertEqual(plain.get_content_subtype(), "plain")

        # Nesting the image under the HTML part keeps it out of a text client's
        # view, where it would otherwise show up as a stray attachment.
        self.assertEqual(related.get_content_type(), "multipart/related")
        html, image = related.iter_parts()
        self.assertIn("cid:logo", html.get_content())
        self.assertEqual(image.get_content_type(), "image/png")
        self.assertEqual(image["Content-ID"], "<logo>")

    def test_inline_images_are_ignored_without_an_html_body(self):
        message = make_client()._build_message(
            "rider@example.com",
            "Your code",
            "Your verification code is 123456.",
            inline_images={"logo": b"\x89PNG fake bytes"},
        )

        self.assertEqual(message.get_content_type(), "text/plain")



class SendTest(unittest.TestCase):
    def test_send_opens_starttls_session_and_delivers_once(self):
        client = make_client()

        with patch("smtplib.SMTP") as mock_smtp:
            server = mock_smtp.return_value.__enter__.return_value
            client.send("rider@example.com", "Your code", "123456")

        mock_smtp.assert_called_once_with("smtp.example.com", 2525)
        server.starttls.assert_called_once_with()
        server.login.assert_called_once_with("sender@example.com", "app-password")
        server.send_message.assert_called_once()

        message = server.send_message.call_args.args[0]
        self.assertEqual(message["To"], "rider@example.com")
        self.assertEqual(message["Subject"], "Your code")

    def test_send_logs_in_before_sending(self):
        client = make_client()
        calls: list[str] = []

        with patch("smtplib.SMTP") as mock_smtp:
            server = mock_smtp.return_value.__enter__.return_value
            server.starttls.side_effect = lambda: calls.append("starttls")
            server.login.side_effect = lambda *a: calls.append("login")
            server.send_message.side_effect = lambda *a: calls.append("send")

            client.send("rider@example.com", "Your code", "123456")

        self.assertEqual(calls, ["starttls", "login", "send"])

    def test_send_propagates_smtp_failures(self):
        client = make_client()

        with patch("smtplib.SMTP") as mock_smtp:
            server = mock_smtp.return_value.__enter__.return_value
            server.login.side_effect = RuntimeError("bad credentials")

            with self.assertRaises(RuntimeError):
                client.send("rider@example.com", "Your code", "123456")

            server.send_message.assert_not_called()


class ResendEmailTest(unittest.TestCase):
    def test_reads_from_env_and_defaults_from_email(self):
        with patch.dict(os.environ, {"RESEND_API_KEY": "re_test_123"}, clear=True):
            client = ResendEmail.from_env()

        self.assertEqual(client.api_key, "re_test_123")
        self.assertIn("onboarding@resend.dev", client.from_email)

    def test_raises_when_api_key_is_missing(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(EmailConfigError) as ctx:
                ResendEmail.from_env()

        self.assertIn("RESEND_API_KEY", str(ctx.exception))

    def test_send_posts_payload_to_resend_api(self):
        client = ResendEmail(api_key="re_test_123", from_email="OpenWorld <noreply@example.com>")
        mock_response = MagicMock()

        with patch("httpx.post", return_value=mock_response) as mock_post:
            client.send(
                "rider@example.com",
                "Your code",
                "123456",
                html_body="<p>123456</p>",
                inline_images={"logo": b"\x89PNG"},
            )

        mock_post.assert_called_once()
        _, kwargs = mock_post.call_args
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer re_test_123")
        self.assertEqual(kwargs["json"]["to"], ["rider@example.com"])
        self.assertEqual(kwargs["json"]["subject"], "Your code")
        self.assertEqual(kwargs["json"]["text"], "123456")
        self.assertEqual(kwargs["json"]["html"], "<p>123456</p>")
        self.assertEqual(kwargs["json"]["attachments"][0]["content_id"], "logo")
        mock_response.raise_for_status.assert_called_once_with()


class SendEmailHelperTest(unittest.TestCase):
    def test_default_provider_is_resend(self):
        self.assertIs(email_module.EMAIL_PROVIDER, ResendEmail)

    def test_builds_a_client_from_env_and_forwards_every_argument(self):
        client = MagicMock()

        with patch.object(ResendEmail, "from_env", return_value=client) as mock_from_env:
            email_module.send_email(
                "rider@example.com",
                "Your code",
                "123456",
                html_body="<p>123456</p>",
                inline_images={"logo": b"\x89PNG"},
            )

        mock_from_env.assert_called_once_with()
        client.send.assert_called_once_with(
            "rider@example.com",
            "Your code",
            "123456",
            html_body="<p>123456</p>",
            inline_images={"logo": b"\x89PNG"},
        )

    def test_can_swap_to_gmail_provider_in_one_line(self):
        with (
            patch.object(email_module, "EMAIL_PROVIDER", GmailEmail),
            patch.dict(os.environ, FULL_ENV, clear=True),
            patch("smtplib.SMTP") as mock_smtp,
        ):
            mock_smtp.return_value.__enter__.return_value = MagicMock()
            email_module.send_email("rider@example.com", "Your code", "123456")

        # One connection, to the configured host — never to smtp.gmail.com.
        mock_smtp.assert_called_once_with("smtp.example.com", 2525)


class AccessSharedEmailTemplateTest(unittest.TestCase):
    def test_access_shared_email_collaborator(self):
        subject, text, html = access_shared_email("Aethelgard", "collaborator", "alice")

        self.assertIn("alice", subject)
        self.assertIn("Aethelgard", subject)
        self.assertIn("collaborator", text)
        self.assertIn("Aethelgard", text)
        self.assertIn("alice", text)
        self.assertIn("notification", text.lower())
        self.assertIn("collaborator", html)
        self.assertIn("Aethelgard", html)
        # Ensure no links in the email body as required
        self.assertNotIn("http://", text)
        self.assertNotIn("https://", text)
        self.assertNotIn("href=", html)

    def test_access_shared_email_viewer(self):
        subject, text, html = access_shared_email("Aethelgard", "viewer", "bob")

        self.assertIn("bob", subject)
        self.assertIn("Aethelgard", subject)
        self.assertIn("viewer", text)
        self.assertIn("bob", text)
        self.assertIn("notification", text.lower())
        self.assertNotIn("http://", text)
        self.assertNotIn("https://", text)
        self.assertNotIn("href=", html)


class AccessRevokedEmailTemplateTest(unittest.TestCase):
    def test_access_revoked_email_collaborator(self):
        subject, text, html = access_revoked_email("Aethelgard", "collaborator", "alice")

        self.assertIn("Aethelgard", subject)
        self.assertIn("revoked", subject.lower())
        self.assertIn("collaborator", text)
        self.assertIn("Aethelgard", text)
        self.assertIn("alice", text)
        self.assertIn("no", text.lower())
        self.assertIn("action", text.lower())
        self.assertIn("collaborator", html)
        self.assertIn("Aethelgard", html)
        self.assertNotIn("http://", text)
        self.assertNotIn("https://", text)
        self.assertNotIn("href=", html)

    def test_access_revoked_email_viewer(self):
        subject, text, html = access_revoked_email("Aethelgard", "viewer", "bob")

        self.assertIn("Aethelgard", subject)
        self.assertIn("revoked", subject.lower())
        self.assertIn("viewer", text)
        self.assertIn("bob", text)
        self.assertIn("no", text.lower())
        self.assertIn("action", text.lower())
        self.assertNotIn("http://", text)
        self.assertNotIn("https://", text)
        self.assertNotIn("href=", html)


if __name__ == "__main__":
    unittest.main()
