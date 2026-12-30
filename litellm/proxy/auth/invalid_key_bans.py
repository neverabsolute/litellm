"""Temporary bans for addresses that try many different API keys the proxy does not know.

Different keys are counted, not failures, so an app retrying one stale key never gets its address banned.
Counts and bans live in each worker's memory, and a restart clears them.
"""

import ipaddress
import math
import time
from collections.abc import Callable, Mapping, Sequence
from typing import Final, Protocol

from fastapi import Request, status
from pydantic import TypeAdapter

from litellm._logging import verbose_proxy_logger
from litellm.caching.in_memory_cache import InMemoryCache
from litellm.constants import (
    INVALID_KEY_BAN_EXEMPT_IPS,
    INVALID_KEY_BAN_MAX_TRACKED_ADDRESSES,
    INVALID_KEY_BAN_SECONDS,
    INVALID_KEY_BAN_WINDOW_SECONDS,
    MAX_INVALID_KEYS_PER_IP,
)
from litellm.proxy._types import ProxyErrorTypes, ProxyException, hash_token
from litellm.proxy.auth.login_throttle import declared_proxy_ranges, source_group
from litellm.proxy.auth.network import (
    TrustedProxyConfig,
    ip_in_networks,
    parse_cidr_ranges_cached,
    resolve_client_ip,
    trusted_client_ip_header,
)

_TRIED_KEYS: Final = TypeAdapter[frozenset[str] | None](frozenset[str] | None)
_BAN_EXPIRY: Final = TypeAdapter[float | None](float | None)


class _Store(Protocol):
    def get_cache(self, key: str) -> object: ...

    def set_cache(self, key: str, value: object) -> None: ...

    def delete_cache(self, key: str) -> None: ...


class AddressBannedError(ProxyException):
    def __init__(self, retry_after: int) -> None:
        super().__init__(
            message="Too many invalid API keys from this address. Try again later.",
            type=ProxyErrorTypes.auth_error,
            param=None,
            code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(retry_after)},
        )


def bannable_address(request: Request, settings: Mapping[str, object], exempt: Sequence[str]) -> str | None:
    """The address to count against. None when it is internal, exempt, or may be a shared proxy because
    ``trusted_proxy_ranges`` does not say what sits in front of LiteLLM."""
    proxies: Final = declared_proxy_ranges(settings)
    if proxies is None:
        return None
    client_ip, _ = resolve_client_ip(
        request,
        TrustedProxyConfig(
            use_forwarded_for=bool(proxies),
            trusted_proxy_cidrs=proxies,
            client_ip_header=trusted_client_ip_header(settings),
        ),
    )
    if client_ip is None or ip_in_networks(
        client_ip, parse_cidr_ranges_cached((*proxies, *exempt), "INVALID_KEY_BAN_EXEMPT_IPS")
    ):
        return None
    group: Final = source_group(client_ip)
    try:
        return group if ipaddress.ip_network(group).is_global else None
    except ValueError:
        return None


class InvalidKeyBans:
    def __init__(
        self,
        *,
        max_keys: int,
        window_seconds: int,
        ban_seconds: int,
        exempt: Sequence[str] = (),
        max_tracked: int = INVALID_KEY_BAN_MAX_TRACKED_ADDRESSES,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._max_keys: Final = max_keys
        self._ban_seconds: Final = ban_seconds
        self._exempt: Final = tuple(exempt)
        self._clock: Final = clock
        self._tried: Final[_Store] = InMemoryCache(
            max_size_in_memory=max_tracked, default_ttl=window_seconds, clock=clock
        )
        self._banned: Final[_Store] = InMemoryCache(
            max_size_in_memory=max_tracked, default_ttl=ban_seconds, clock=clock
        )

    def refuse_if_banned(self, request: Request, settings: Mapping[str, object]) -> None:
        address: Final = self._address(request, settings)
        if address is None:
            return
        expires_at: Final = _BAN_EXPIRY.validate_python(self._banned.get_cache(address))
        remaining: Final = 0 if expires_at is None else math.ceil(expires_at - self._clock())
        if remaining > 0:
            raise AddressBannedError(remaining)

    def record_invalid_key(self, request: Request, settings: Mapping[str, object], api_key: str) -> None:
        address: Final = self._address(request, settings)
        if address is None:
            return
        tried: Final = (_TRIED_KEYS.validate_python(self._tried.get_cache(address)) or frozenset()) | {
            hash_token(api_key)
        }
        if len(tried) <= self._max_keys:
            self._tried.set_cache(address, tried)
            return
        self._tried.delete_cache(address)
        self._banned.set_cache(address, self._clock() + self._ban_seconds)
        verbose_proxy_logger.warning(
            "Banned %s for %s seconds after it tried %s different invalid API keys",
            address,
            self._ban_seconds,
            len(tried),
        )

    def _address(self, request: Request, settings: Mapping[str, object]) -> str | None:
        return bannable_address(request, settings, self._exempt) if self._max_keys > 0 else None


invalid_key_bans: Final = InvalidKeyBans(
    max_keys=MAX_INVALID_KEYS_PER_IP,
    window_seconds=INVALID_KEY_BAN_WINDOW_SECONDS,
    ban_seconds=INVALID_KEY_BAN_SECONDS,
    exempt=INVALID_KEY_BAN_EXEMPT_IPS,
)
