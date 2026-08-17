import hashlib


def hash_password(password: str) -> str:
    """SHA-256 hex digest of a password.

    Applied before a password reaches either the users table or api_logs, so
    plaintext is never persisted. Hashing happens server-side: the client keeps
    sending the plaintext over TLS, which lets the backend enforce the strength
    rules and stops the digest itself from becoming the shared secret.
    """
    return hashlib.sha256(str(password).encode("utf-8")).hexdigest()
