"""
DRIVE's VIN, read from the private settings file instead of the code.

The repo is public, so the real VIN must never be written in a tracked file.
Put one line in D:\\Projects\\Forge\\shared\\.env (gitignored):

    DRIVE_VIN=<your 17-character VIN>

If it is missing or not a valid VIN, DRIVE falls back to a placeholder (and
vin_status() says why, without ever printing the value).

Priority (Lesson #12): the .env file wins over a Windows system variable.
"""
import os
import re

from dotenv import dotenv_values

PLACEHOLDER_VIN = "EXAMPLEVIN0000000"   # deliberately NOT a valid VIN (contains I)

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_ENV_PATH = os.path.join(_REPO_ROOT, "shared", ".env")

# A real VIN: 17 characters, letters I, O and Q are never used.
_VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")


def _raw_value(env_path):
    path = env_path or os.environ.get("FORGE_ENV_PATH") or DEFAULT_ENV_PATH
    from_file = None
    if os.path.isfile(path):
        from_file = dotenv_values(path).get("DRIVE_VIN")
    value = from_file if from_file else os.environ.get("DRIVE_VIN")
    return (value or "").strip().upper()


def vin_status(env_path=None):
    """'ok', 'not set' or 'invalid'. Never returns the VIN itself."""
    value = _raw_value(env_path)
    if not value:
        return "not set"
    return "ok" if _VIN_RE.match(value) else "invalid"


def get_vin(env_path=None):
    """The real VIN when it is set and valid, otherwise the placeholder."""
    value = _raw_value(env_path)
    return value if _VIN_RE.match(value) else PLACEHOLDER_VIN