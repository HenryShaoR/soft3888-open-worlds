"""OpenWorld transactional email templates.

Every template returns (subject, text_body, html_body) so the caller can hand
all three straight to utils.email.send_email. The HTML is the copy of record:
each template keeps a plain-text twin saying the same thing, for clients that
show text/plain instead.
"""

from pathlib import Path

APP_NAME = "OpenWorld"

# Palette lifted from the frontend so the emails read as the same product.
BG = "#0b0a16"
BG_WASH = "linear-gradient(160deg,#1a1233 0%,#0b0a16 46%,#07161d 100%)"
BORDER = "#282437"
HEADING = "#f4f2fb"
BODY = "#a8adba"
MUTED = "#6f6d77"
ACCENT = "#a98dff"
BRAND = "#7d38e8"

# Placeholder mark, rasterised from frontend/src/assets/react.svg. It travels as
# an attachment referenced by Content-ID rather than a data: URI, because Gmail
# and Outlook both strip data: URIs out of image tags. Swap the PNG to rebrand.
LOGO_CID = "openworld-logo"
LOGO_PATH = Path(__file__).with_name("assets") / "logo.png"
LOGO_PNG = LOGO_PATH.read_bytes()

# Hand to send_email alongside html_body so the cid: reference resolves.
INLINE_IMAGES = {LOGO_CID: LOGO_PNG}

FOOTER_HTML = f"This email is automatically sent by {APP_NAME} &dash; do not reply"
FOOTER_TEXT = f"This email is automatically sent by {APP_NAME} - do not reply"


def _plain(markup: str) -> str:
    """Same sentence as the HTML, with the entities spelled out."""
    return (
        markup.replace("&mdash;", "-")
        .replace("&dash;", "-")
        .replace("&#39;", "'")
        .replace("&middot;", "-")
    )


def _shell(title: str, preheader: str, content: str) -> str:
    """Flat frame every email shares: logo, brand hairline, content, footer.

    No card - the content sits straight on the tinted background, and rules do
    the separating that a border would otherwise do.
    """
    return f"""\
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>{title}</title>
</head>
<body style="margin:0; padding:0; background-color:{BG}; background-image:{BG_WASH}; -webkit-font-smoothing:antialiased;">
<div style="display:none; max-height:0; overflow:hidden; opacity:0; color:transparent;">{preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{BG}" style="background-color:{BG};">
<tr>
<td align="center" bgcolor="{BG}" style="background-color:{BG}; background-image:{BG_WASH}; padding:48px 24px 56px 24px;">

  <table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px; max-width:100%;">

    <!-- Wordmark -->
    <tr>
      <td align="left" style="padding:0 0 22px 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td width="32" valign="middle" style="width:32px;"><img src="cid:{LOGO_CID}" width="32" height="28" alt="{APP_NAME}" style="display:block; width:32px; height:28px; border:0; outline:none;"></td>
            <td style="padding-left:10px; font-family:Helvetica,Arial,sans-serif; font-size:15px; font-weight:bold; letter-spacing:0.2px; color:{HEADING};">{APP_NAME}</td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Brand hairline -->
    <tr>
      <td height="2" style="font-size:0; line-height:0; height:2px; background-color:{BRAND}; background-image:linear-gradient(90deg,#7d38e8,#31b9c8);">&nbsp;</td>
    </tr>

    <!-- Content -->
    <tr>
      <td style="padding:34px 0 0 0;">
{content}
      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="padding:36px 0 0 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td height="1" style="font-size:0; line-height:0; height:1px; background-color:{BORDER};">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding-top:16px; font-family:Helvetica,Arial,sans-serif; font-size:12px; line-height:19px; color:{MUTED};">
              {FOOTER_HTML}
            </td>
          </tr>
        </table>
      </td>
    </tr>

  </table>

</td>
</tr>
</table>
</body>
</html>
"""


def verification_code_email(code: str, purpose: str = "register") -> tuple[str, str, str]:
    registering = purpose == "register"

    subject = (
        f"Your {APP_NAME} verification code"
        if registering
        else f"Reset your {APP_NAME} password"
    )
    heading = "Verify your email" if registering else "Reset your password"
    lead = (
        f"Enter the code below to finish creating your {APP_NAME} account."
        if registering
        else "Enter the code below to change your password"
    )
    tail = (
        "Didn&#39;t try to sign up? You can safely ignore this email"
        if registering
        else "Didn&#39;t request a reset? You can safely ignore this email &mdash; your password stays unchanged."
    )

    text = (
        f"{heading}\n\n"
        f"{_plain(lead)}\n\n"
        f"    {code}\n\n"
        "This code expires in 5 minutes and can only be used once.\n\n"
        f"{_plain(tail)}\n\n"
        f"{FOOTER_TEXT}"
    )

    content = f"""\
        <h1 style="margin:0 0 14px 0; font-family:Helvetica,Arial,sans-serif; font-size:26px; line-height:34px; font-weight:bold; letter-spacing:-0.4px; color:{HEADING};">{heading}</h1>
        <p style="margin:0 0 32px 0; font-family:Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; color:{BODY};">{lead}</p>

        <div style="font-family:'SFMono-Regular',Consolas,'Courier New',monospace; font-size:40px; line-height:46px; font-weight:bold; letter-spacing:12px; text-indent:12px; color:{HEADING};">{code}</div>
        <div style="padding-top:12px; font-family:Helvetica,Arial,sans-serif; font-size:11px; line-height:18px; letter-spacing:1px; text-transform:uppercase; color:{ACCENT};">Expires in 5 minutes &middot; single use</div>

        <p style="margin:34px 0 0 0; font-family:Helvetica,Arial,sans-serif; font-size:13px; line-height:21px; color:{MUTED};">{tail}</p>
"""

    return subject, text, _shell(subject, f"Your code is {code}. It expires in 5 minutes.", content)


def welcome_email(username: str) -> tuple[str, str, str]:
    subject = f"Welcome to {APP_NAME}, {username}"

    steps = [
        ("Create a world", "Give it a name and a one-line premise &mdash; that is enough to start."),
        ("Add your first entities", "Characters, factions, locations, items, events."),
        ("Let AI co-write", "Turn a rough idea into a structured entity with traits, history, and relationships."),
    ]

    rows = "".join(
        f"""\
          <tr>
            <td width="24" valign="top" style="padding:0 0 18px 0; font-family:Helvetica,Arial,sans-serif; font-size:13px; line-height:22px; font-weight:bold; color:{ACCENT};">{index}</td>
            <td valign="top" style="padding:0 0 18px 0; font-family:Helvetica,Arial,sans-serif;">
              <div style="font-size:14px; line-height:22px; font-weight:bold; color:{HEADING};">{title}</div>
              <div style="font-size:13px; line-height:21px; color:{BODY};">{detail}</div>
            </td>
          </tr>"""
        for index, (title, detail) in enumerate(steps, start=1)
    )

    text = (
        f"You're in, {username}.\n\n"
        f"Your {APP_NAME} account is ready. Here's a good order to start in:\n\n"
        + "\n".join(
            f"  {index}. {title} - {_plain(detail)}"
            for index, (title, detail) in enumerate(steps, start=1)
        )
        + f"\n\n{FOOTER_TEXT}"
    )

    content = f"""\
        <h1 style="margin:0 0 14px 0; font-family:Helvetica,Arial,sans-serif; font-size:26px; line-height:34px; font-weight:bold; letter-spacing:-0.4px; color:{HEADING};">You&#39;re in, {username}.</h1>
        <p style="margin:0 0 30px 0; font-family:Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; color:{BODY};">Your {APP_NAME} account is ready. Here is a good order to start in.</p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
{rows}
        </table>
"""

    return subject, text, _shell(subject, f"Your {APP_NAME} account is ready.", content)


def password_changed_email() -> tuple[str, str, str]:
    """Sent after a password change succeeds, so a hijacked account is noticed."""
    subject = f"Your {APP_NAME} password was changed"

    lead = (
        f"Your {APP_NAME} password was just changed. If this action is not made by you, "
        "please change your password immediately."
    )

    text = (
        f"Your password was changed\n\n"
        f"{_plain(lead)}\n\n"
        f"{FOOTER_TEXT}"
    )

    content = f"""\
        <h1 style="margin:0 0 14px 0; font-family:Helvetica,Arial,sans-serif; font-size:26px; line-height:34px; font-weight:bold; letter-spacing:-0.4px; color:{HEADING};">Your password was changed</h1>
        <p style="margin:0 0 32px 0; font-family:Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; color:{BODY};">{lead}</p>
"""

    return subject, text, _shell(subject, f"Your {APP_NAME} password was just changed.", content)


def access_shared_email(
    world_name: str,
    role: str,
    inviter_username: str,
) -> tuple[str, str, str]:
    """Sent when an owner invites a user to collaborate or view a world."""
    role_label = "collaborator" if role == "collaborator" else "viewer"
    subject = f"{inviter_username} invited you to {world_name} on {APP_NAME}"
    heading = "World Access Invitation"
    lead = (
        f"{inviter_username} has invited you to be a {role_label} on the world &ldquo;{world_name}&rdquo;."
    )
    instruction = (
        f"To accept or decline this invitation, log in to your {APP_NAME} account and check your notifications."
    )

    text = (
        f"{heading}\n\n"
        f"{inviter_username} has invited you to be a {role_label} on the world \"{world_name}\".\n\n"
        f"{instruction}\n\n"
        f"{FOOTER_TEXT}"
    )

    content = f"""\
        <h1 style="margin:0 0 14px 0; font-family:Helvetica,Arial,sans-serif; font-size:26px; line-height:34px; font-weight:bold; letter-spacing:-0.4px; color:{HEADING};">{heading}</h1>
        <p style="margin:0 0 16px 0; font-family:Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; color:{BODY};">{lead}</p>
        <p style="margin:0 0 32px 0; font-family:Helvetica,Arial,sans-serif; font-size:14px; line-height:22px; color:{MUTED};">{instruction}</p>
"""

    return subject, text, _shell(subject, f"{inviter_username} invited you to {world_name} as a {role_label}.", content)


def access_revoked_email(
    world_name: str,
    role: str,
    owner_username: str,
) -> tuple[str, str, str]:
    """Sent when an owner revokes a user's collaborator or viewer access."""
    role_label = "collaborator" if role == "collaborator" else "viewer"
    subject = f"Your {role_label} access to {world_name} on {APP_NAME} was revoked"
    heading = "World Access Revoked"
    lead = (
        f"{owner_username} has revoked your {role_label} access to the world &ldquo;{world_name}&rdquo;."
    )
    tail = "No further action is required on your part."

    text = (
        f"{heading}\n\n"
        f"{owner_username} has revoked your {role_label} access to the world \"{world_name}\".\n\n"
        f"{tail}\n\n"
        f"{FOOTER_TEXT}"
    )

    content = f"""\
        <h1 style="margin:0 0 14px 0; font-family:Helvetica,Arial,sans-serif; font-size:26px; line-height:34px; font-weight:bold; letter-spacing:-0.4px; color:{HEADING};">{heading}</h1>
        <p style="margin:0 0 16px 0; font-family:Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; color:{BODY};">{lead}</p>
        <p style="margin:0 0 32px 0; font-family:Helvetica,Arial,sans-serif; font-size:14px; line-height:22px; color:{MUTED};">{tail}</p>
"""

    return subject, text, _shell(subject, f"Your access to {world_name} was revoked by {owner_username}.", content)


if __name__ == "__main__":
    """Write browsable copies of every template: python -m utils.email_templates"""
    import base64

    out = Path(__file__).resolve().parents[2] / "docs" / "email-preview"
    out.mkdir(parents=True, exist_ok=True)

    # A browser cannot resolve cid:, so the preview carries the logo inline.
    data_uri = "data:image/png;base64," + base64.b64encode(LOGO_PNG).decode("ascii")

    previews = {
        "verification-code.html": verification_code_email("483920"),
        "welcome.html": welcome_email("tristanchen22"),
        "password-reset.html": verification_code_email("605174", purpose="reset"),
        "password-changed.html": password_changed_email(),
        "access-shared.html": access_shared_email("Aethelgard", "collaborator", "alice"),
        "access-revoked.html": access_revoked_email("Aethelgard", "collaborator", "alice"),
    }

    for filename, (subject, _text, html) in previews.items():
        browsable = html.replace(f"cid:{LOGO_CID}", data_uri)
        (out / filename).write_text(browsable, encoding="utf-8")
        print(f"{out / filename}  —  {subject}")
