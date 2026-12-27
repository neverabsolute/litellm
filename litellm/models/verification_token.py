"""
Verification token table model.

Canonical definition for ``litellm_verificationtoken``. Re-exported from
``litellm.proxy._types`` for backwards compatibility.
"""

from collections.abc import Mapping
from datetime import datetime
from typing import Final

from pydantic import ConfigDict, model_validator
from typing_extensions import Self

from litellm.models.object_permission import LiteLLM_ObjectPermissionTable
from litellm.types.llms.base import LiteLLMPydanticObjectBase


def effective_allowed_ips(
    column: list[str] | None,  # mutable-ok: matches the allowed_ips field, a Prisma list
    metadata: Mapping[str, object] | None,
) -> list[str] | None:  # mutable-ok: matches the allowed_ips field, a Prisma list
    """Keys restricted before the `allowed_ips` column existed keep the list in metadata until their next edit.
    A row read straight from the database needs this too, because its empty column hides that list."""
    stored: Final[object] = None if column else (metadata or {}).get("allowed_ips")
    return _allowed_ip_entries(stored) if stored else column


def _allowed_ip_entries(stored: object) -> list[str]:  # mutable-ok: matches the allowed_ips field, a Prisma list
    if isinstance(stored, str):
        return [entry.strip() for entry in stored.split(",") if entry.strip()]
    return [str(entry) for entry in stored] if isinstance(stored, (list, tuple)) else [str(stored)]


class LiteLLM_VerificationToken(LiteLLMPydanticObjectBase):
    key_id: str | None = None
    token: str | None = None
    key_name: str | None = None
    key_alias: str | None = None
    spend: float = 0.0
    total_spend: float = 0.0
    max_budget: float | None = None
    expires: str | datetime | None = None
    models: list = []
    aliases: dict = {}
    config: dict = {}
    user_id: str | None = None
    team_id: str | None = None
    agent_id: str | None = None
    project_id: str | None = None
    max_parallel_requests: int | None = None
    metadata: dict = {}
    tpm_limit: int | None = None
    rpm_limit: int | None = None
    tpd_limit: int | None = None
    budget_duration: str | None = None
    budget_reset_at: datetime | None = None
    allowed_cache_controls: list[object] | None = []
    allowed_routes: list | None = []
    allowed_ips: list[str] | None = None  # mutable-ok: cache and Prisma archive use a list
    key_type: str | None = None
    permissions: dict = {}
    model_spend: dict = {}
    model_max_budget: dict = {}
    budget_fallbacks: dict[str, list[str]] = {}
    soft_budget_cooldown: bool = False
    blocked: bool | None = None
    litellm_budget_table: dict | None = None
    budget_id: str | None = None
    org_id: str | None = None  # org id for a given key
    created_at: datetime | None = None
    created_by: str | None = None
    updated_at: datetime | None = None
    updated_by: str | None = None
    settings_updated_at: datetime | None = None
    last_active: datetime | None = None
    object_permission_id: str | None = None
    object_permission: LiteLLM_ObjectPermissionTable | None = None
    access_group_ids: list[str] | None = None
    rotation_count: int | None = 0
    auto_rotate: bool | None = False
    rotation_interval: str | None = None
    last_rotation_at: datetime | None = None
    key_rotation_at: datetime | None = None
    router_settings: dict | None = None
    budget_limits: list[dict] | None = None
    model_config = ConfigDict(protected_namespaces=())

    @model_validator(mode="after")
    def _read_allowed_ips_stored_in_metadata(self) -> Self:
        self.allowed_ips = effective_allowed_ips(self.allowed_ips, self.metadata)
        return self


class LiteLLM_DeletedVerificationToken(LiteLLM_VerificationToken):
    """Audit record for deleted keys; mirrors the token plus deletion metadata."""

    id: str | None = None
    organization_id: str | None = None
    deleted_at: datetime | None = None
    deleted_by: str | None = None
    deleted_by_api_key: str | None = None
    litellm_changed_by: str | None = None

    model_config = ConfigDict(protected_namespaces=())
