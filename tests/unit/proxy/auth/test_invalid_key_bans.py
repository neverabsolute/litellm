from typing import Final

import pytest
from fastapi import Request

from litellm.proxy.auth.invalid_key_bans import AddressBannedError, InvalidKeyBans

_SETTINGS: Final = {"trusted_proxy_ranges": ["10.0.0.0/8"]}
_GUESSER: Final = "8.8.8.8"


class _Clock:
    def __init__(self) -> None:
        self.now = 1_000.0

    def __call__(self) -> float:
        return self.now


def _request(client: str, peer: str = "10.0.1.5") -> Request:
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/v1/chat/completions",
            "headers": [(b"x-forwarded-for", client.encode())],
            "client": (peer, 1),
        }
    )


def _bans(clock: _Clock, max_keys: int = 3, exempt: tuple[str, ...] = ()) -> InvalidKeyBans:
    return InvalidKeyBans(max_keys=max_keys, window_seconds=600, ban_seconds=3600, exempt=exempt, clock=clock)


def _guess(bans: InvalidKeyBans, client: str, keys: int, settings: dict[str, object] = _SETTINGS) -> None:
    for n in range(keys):
        bans.record_invalid_key(_request(client), settings, f"sk-guess-{n}")


def _is_banned(bans: InvalidKeyBans, client: str, settings: dict[str, object] = _SETTINGS) -> bool:
    try:
        bans.refuse_if_banned(_request(client), settings)
    except AddressBannedError:
        return True
    return False


def test_one_key_over_the_limit_bans_only_that_address_until_the_ban_ends() -> None:
    clock: Final = _Clock()
    bans: Final = _bans(clock)

    _guess(bans, _GUESSER, 3)
    assert not _is_banned(bans, _GUESSER)

    _guess(bans, _GUESSER, 4)
    clock.now += 600
    with pytest.raises(AddressBannedError) as refused:
        bans.refuse_if_banned(_request(_GUESSER), _SETTINGS)
    assert (refused.value.code, refused.value.headers) == ("429", {"Retry-After": "3000"})
    assert not _is_banned(bans, "1.1.1.1")

    clock.now += 3001
    assert not _is_banned(bans, _GUESSER)


def test_an_app_retrying_one_stale_key_is_never_banned() -> None:
    bans: Final = _bans(_Clock())
    for _ in range(50):
        bans.record_invalid_key(_request(_GUESSER), _SETTINGS, "sk-stale")

    assert not _is_banned(bans, _GUESSER)


def test_wrong_keys_spread_past_the_window_do_not_add_up() -> None:
    clock: Final = _Clock()
    bans: Final = _bans(clock)
    for n in range(8):
        bans.record_invalid_key(_request(_GUESSER), _SETTINGS, f"sk-guess-{n}")
        clock.now += 301

    assert not _is_banned(bans, _GUESSER)


@pytest.mark.parametrize(
    ("client", "settings", "exempt", "max_keys"),
    [
        (_GUESSER, {}, (), 3),
        (_GUESSER, {"use_x_forwarded_for": True}, (), 3),
        ("192.168.1.20", _SETTINGS, (), 3),
        ("10.0.1.9", _SETTINGS, (), 3),
        ("not-an-ip", _SETTINGS, (), 3),
        (_GUESSER, {"trusted_proxy_ranges": ["10.0.0.0/8", "8.8.8.0/24"]}, (), 3),
        (_GUESSER, _SETTINGS, ("8.8.8.0/24",), 3),
        (_GUESSER, _SETTINGS, (), 0),
    ],
)
def test_shared_internal_and_exempt_addresses_are_never_banned(
    client: str, settings: dict[str, object], exempt: tuple[str, ...], max_keys: int
) -> None:
    bans: Final = _bans(_Clock(), max_keys=max_keys, exempt=exempt)

    _guess(bans, client, 20, settings)

    assert not _is_banned(bans, client, settings)


def test_a_direct_caller_cannot_get_another_address_banned() -> None:
    bans: Final = _bans(_Clock())
    settings: Final = {"trusted_proxy_ranges": [], "use_x_forwarded_for": True}
    for n in range(4):
        bans.record_invalid_key(_request("1.1.1.1", peer=_GUESSER), settings, f"sk-guess-{n}")

    with pytest.raises(AddressBannedError):
        bans.refuse_if_banned(_request("1.0.0.1", peer=_GUESSER), settings)
    bans.refuse_if_banned(_request(_GUESSER, peer="1.1.1.1"), settings)


def test_an_ipv6_guesser_cannot_escape_by_changing_address_inside_its_network() -> None:
    bans: Final = _bans(_Clock())
    for n in range(4):
        bans.record_invalid_key(_request(f"2606:4700:1:1::{n + 1}"), _SETTINGS, f"sk-guess-{n}")

    assert _is_banned(bans, "2606:4700:1:1::ffff")
    assert not _is_banned(bans, "2606:4700:1:2::1")
