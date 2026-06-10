"""Unit tests for pure utility functions: auth hashing and color picking."""
import pytest
from app.auth import hash_password, verify_password
from app.colors import pick_color, PALETTE


# ---------------------------------------------------------------------------
# auth.py
# ---------------------------------------------------------------------------

def test_hash_is_not_plain():
    assert hash_password("secret") != "secret"


def test_verify_correct_password():
    hashed = hash_password("mypassword")
    assert verify_password("mypassword", hashed) is True


def test_verify_wrong_password():
    hashed = hash_password("mypassword")
    assert verify_password("wrong", hashed) is False


def test_hash_is_unique_per_call():
    h1 = hash_password("same")
    h2 = hash_password("same")
    assert h1 != h2  # bcrypt uses random salt


def test_verify_empty_password():
    hashed = hash_password("")
    assert verify_password("", hashed) is True
    assert verify_password(" ", hashed) is False


# ---------------------------------------------------------------------------
# colors.py
# ---------------------------------------------------------------------------

def test_pick_first_color_when_none_used():
    assert pick_color([]) == PALETTE[0]


def test_pick_skips_used_colors():
    used = PALETTE[:3]
    assert pick_color(used) == PALETTE[3]


def test_pick_cycles_when_all_used():
    # Use all colors: next call wraps around
    color = pick_color(PALETTE)
    assert color in PALETTE  # cycles rather than failing


def test_pick_color_all_different_until_exhausted():
    picked = []
    used: list[str] = []
    for _ in range(len(PALETTE)):
        c = pick_color(used)
        assert c not in used
        picked.append(c)
        used.append(c)
    assert len(set(picked)) == len(PALETTE)
