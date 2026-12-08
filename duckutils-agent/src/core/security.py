"""Security utilities for encryption/decryption using Fernet."""

from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from src.core.config import get_settings


@lru_cache
def _fernet() -> Fernet:
    """Get cached Fernet instance using the encryption key from settings."""
    key = get_settings().encryption_key
    if not key:
        raise ValueError(
            'ENCRYPTION_KEY is not set. Generate one with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"'
        )
    return Fernet(key.encode())


def encrypt_secret(plaintext: str) -> str:
    """Encrypt a plaintext secret using Fernet."""
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt_secret(token: str) -> str:
    """Decrypt a Fernet token back to plaintext.

    Used to decrypt API keys stored in the database before using them.
    Raises ValueError if the token is invalid or the encryption key is wrong.
    """
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken as e:
        raise ValueError("Failed to decrypt secret: invalid token or wrong encryption key") from e
