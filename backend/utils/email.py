import os
import smtplib
from abc import ABC, abstractmethod
from dataclasses import dataclass
from email.message import EmailMessage

from dotenv import load_dotenv


load_dotenv()


class EmailConfigError(RuntimeError):
    pass


def _get_required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise EmailConfigError(f"Missing required environment variable: {name}")
    return value


class Email(ABC):
    @abstractmethod
    def send(
        self,
        to_email: str,
        subject: str,
        body: str,
        *,
        html_body: str | None = None,
        inline_images: dict[str, bytes] | None = None,
    ) -> None:
        pass


@dataclass
class GmailEmail(Email):
    smtp_host: str
    smtp_port: int
    smtp_username: str
    smtp_password: str
    from_email: str

    @classmethod
    def from_env(cls) -> "GmailEmail":
        smtp_username = _get_required_env("GMAIL_USERNAME")

        return cls(
            smtp_host=os.getenv("GMAIL_SMTP_HOST", "smtp.gmail.com"),
            smtp_port=int(os.getenv("GMAIL_SMTP_PORT", "587")),
            smtp_username=smtp_username,
            smtp_password=_get_required_env("GMAIL_APP_PASSWORD"),
            from_email=os.getenv("GMAIL_FROM_EMAIL", smtp_username),
        )

    def send(
        self,
        to_email: str,
        subject: str,
        body: str,
        *,
        html_body: str | None = None,
        inline_images: dict[str, bytes] | None = None,
    ) -> None:
        message = self._build_message(
            to_email,
            subject,
            body,
            html_body=html_body,
            inline_images=inline_images,
        )

        with smtplib.SMTP(self.smtp_host, self.smtp_port) as server:
            server.starttls()
            server.login(self.smtp_username, self.smtp_password)
            server.send_message(message)

    def _build_message(
        self,
        to_email: str,
        subject: str,
        body: str,
        *,
        html_body: str | None = None,
        inline_images: dict[str, bytes] | None = None,
    ) -> EmailMessage:
        message = EmailMessage()
        message["From"] = self.from_email
        message["To"] = to_email
        message["Subject"] = subject
        message.set_content(body)

        if html_body:
            message.add_alternative(html_body, subtype="html")

            # Related parts hang off the HTML alternative, not the message, so a
            # text-only client never sees a stray image attachment.
            for content_id, image in (inline_images or {}).items():
                message.get_payload()[-1].add_related(
                    image,
                    maintype="image",
                    subtype="png",
                    cid=f"<{content_id}>",
                )

        return message


def send_email(
    to_email: str,
    subject: str,
    body: str,
    *,
    html_body: str | None = None,
    inline_images: dict[str, bytes] | None = None,
) -> None:
    GmailEmail.from_env().send(
        to_email,
        subject,
        body,
        html_body=html_body,
        inline_images=inline_images,
    )
