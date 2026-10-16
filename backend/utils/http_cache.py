"""Cache-Control headers for read endpoints.

Every response here is authorised per user, and CORS runs with credentials, so
a shared cache must never be allowed to hold one. The directive is therefore
always `private`: the end user's own browser may reuse the response, a proxy or
CDN between us may not. Anything not listed is marked `no-store` rather than
left unset, so a new endpoint has to opt in deliberately instead of inheriting
whatever the browser heuristically decides.
"""

import re


PRIVATE_MAX_AGE = (
    (re.compile(r"^/worlds/\d+/entities/\d+/relations$"), None),
    (re.compile(r"^/worlds/\d+/entities/\d+/versions$"), None),
    (re.compile(r"^/worlds/\d+/entities/\d+$"), None),
    (re.compile(r"^/worlds/\d+/entities$"), None),
    (re.compile(r"^/worlds/\d+/relations/\d+$"), 30),
    (re.compile(r"^/worlds/\d+/relations$"), 30),
    (re.compile(r"^/worlds/\d+/versions$"), 60),
    # World details include current membership (can_edit/user_role). Always
    # reach the endpoint so its database permission checks run, even on cache hits.
    (re.compile(r"^/worlds$"), 60),
    (re.compile(r"^/users/\d+$"), 120),
)


def cache_control_for(method: str, status_code: int, path: str) -> str:
    if method != "GET" or status_code != 200:
        return "no-store"

    # Versioned content may contain drafts, mutable releases and current roles.
    # Recheck permissions and revisions even when the browser has an old body.
    if re.match(r"^/worlds/\d+(?:/|$)", path):
        return "no-store"

    for pattern, max_age in PRIVATE_MAX_AGE:
        if pattern.match(path):
            # Entity lists and details change when entities or world versions
            # are written. Keep validators, but force browsers to revalidate so
            # a successful mutation cannot leave these views stale for 30s.
            if max_age is None:
                return "private, no-cache"
            return f"private, max-age={max_age}"

    return "no-store"
