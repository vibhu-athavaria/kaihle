"""Unit tests for the startup check that public signup cannot run without its CAPTCHA."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_settings_when_signup_enabled_without_turnstile_secret_then_startup_fails() -> None:
    with pytest.raises(ValidationError, match="TURNSTILE_SECRET_KEY"):
        Settings(_env_file=None, environment="development", workspace_signup_enabled=True, turnstile_secret_key="")


def test_settings_when_signup_enabled_with_turnstile_secret_then_loads() -> None:
    loaded = Settings(
        _env_file=None, environment="development", workspace_signup_enabled=True, turnstile_secret_key="secret"
    )

    assert loaded.workspace_signup_enabled is True


def test_settings_when_signup_disabled_then_turnstile_secret_not_required() -> None:
    loaded = Settings(_env_file=None, environment="development", workspace_signup_enabled=False)

    assert loaded.turnstile_secret_key == ""
