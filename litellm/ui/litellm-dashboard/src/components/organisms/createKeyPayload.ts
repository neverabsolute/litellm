import { ipEntriesFromText } from "@/utils/ipAddress";
import { mapDisplayToInternalNames } from "../callback_info_helpers";
import { NEVER_RESETS_BUDGET_DURATION } from "../common_components/budget_duration_dropdown";
import type { RouterSettingsAccordionValue } from "../common_components/RouterSettingsAccordion";
import {
  type BudgetAlertRow,
  budgetAlertEmailsFromRows,
  budgetAlertEmailsMetadata,
  KEY_MAX_BUDGET_ALERT_EMAILS_KEY,
} from "../key_team_helpers/budgetAlertEmails";
import type { BudgetWindowEntry } from "../key_team_helpers/BudgetWindowsEditor";
import type { ModelMaxBudget } from "../key_team_helpers/ModelMaxBudgetEditor";
import { modelRowsToLimits, type ModelRateLimitEntry } from "../key_team_helpers/ModelRateLimitEditor";
import { tagRowsToLimits, type TagRateLimitEntry } from "../key_team_helpers/TagRateLimitEditor";
import { withoutAllowedIps } from "../templates/keyAllowedIps";

export interface KeyLoggingSetting {
  callback_name?: string;
}

export interface ExistingKey {
  readonly team_id?: string | null;
  readonly key_alias?: string | null;
}

export interface KeyCreateInput {
  readonly formValues: Record<string, unknown>;
  readonly existingKeys: readonly ExistingKey[] | null;
  readonly keyOwner: string;
  readonly userID: string | null;
  readonly loggingSettings: KeyLoggingSetting[];
  readonly disabledCallbacks: string[];
  readonly autoRotationEnabled: boolean;
  readonly rotationInterval: string;
  readonly modelAliases: Record<string, string>;
  readonly routerSettings: RouterSettingsAccordionValue | null;
  readonly budgetLimits: BudgetWindowEntry[];
  readonly tagRateLimits: TagRateLimitEntry[];
  readonly modelRateLimits: ModelRateLimitEntry[];
  readonly budgetFallbacks: Record<string, string[]>;
  readonly modelMaxBudget: ModelMaxBudget;
}

export type KeyPayloadResult =
  | {
      readonly kind: "ok";
      readonly payload: Record<string, unknown>;
      readonly endpoint: "standard" | "service_account";
    }
  | { readonly kind: "duplicate_alias"; readonly alias: string; readonly teamId: string | null };

const parseMetadata = (raw: unknown): unknown => {
  try {
    return JSON.parse((raw as string) || "{}");
  } catch (error) {
    console.error("Error parsing metadata:", error);
    return {};
  }
};

const buildMetadataJson = (values: Record<string, unknown>, input: KeyCreateInput): string => {
  const parsed = parseMetadata(values.metadata);
  if (input.keyOwner === "service_account") {
    (parsed as Record<string, unknown>).service_account_id = values.key_alias;
  }
  const logged =
    input.loggingSettings.length > 0
      ? { ...(parsed as object), logging: input.loggingSettings.filter((config) => config.callback_name) }
      : parsed;
  const disabled =
    input.disabledCallbacks.length > 0
      ? { ...(logged as object), litellm_disabled_callbacks: mapDisplayToInternalNames(input.disabledCallbacks) }
      : logged;
  const metadataObject = disabled ?? {};
  const alertEmails = budgetAlertEmailsMetadata(
    budgetAlertEmailsFromRows((values[KEY_MAX_BUDGET_ALERT_EMAILS_KEY] as readonly BudgetAlertRow[] | undefined) ?? []),
    KEY_MAX_BUDGET_ALERT_EMAILS_KEY,
    metadataObject,
  );
  if (typeof metadataObject !== "object" || Array.isArray(metadataObject)) return JSON.stringify(metadataObject);
  const { [KEY_MAX_BUDGET_ALERT_EMAILS_KEY]: _typedAlertEmails, ...withoutTypedAlertEmails } = metadataObject as Record<
    string,
    unknown
  >;
  return JSON.stringify({ ...withoutAllowedIps(withoutTypedAlertEmails), ...alertEmails });
};

const duplicateAlias = (input: KeyCreateInput): { alias: string; teamId: string | null } | undefined => {
  const alias = (input.formValues?.key_alias as string | undefined) ?? "";
  const teamId = (input.formValues?.team_id as string | undefined) ?? null;
  const taken = (input.existingKeys ?? []).filter((key) => key.team_id === teamId).map((key) => key.key_alias);
  return taken.includes(alias) ? { alias, teamId } : undefined;
};

export const buildKeyCreatePayload = (input: KeyCreateInput): KeyPayloadResult => {
  const duplicate = duplicateAlias(input);
  if (duplicate) {
    return { kind: "duplicate_alias", ...duplicate };
  }

  const values = input.formValues;
  const { [KEY_MAX_BUDGET_ALERT_EMAILS_KEY]: _alertRows, ...submittedValues } = values;

  const duration = values.duration;
  const validWindows = input.budgetLimits.filter(
    (window) => window.budget_duration && window.max_budget !== null && window.max_budget !== undefined,
  );
  const { tag_rpm_limit } = tagRowsToLimits(input.tagRateLimits);
  const { model_tpm_limit, model_rpm_limit } = modelRowsToLimits(input.modelRateLimits);
  const routerSettings = input.routerSettings?.router_settings;
  const configuredRouterSettings =
    routerSettings &&
    Object.values(routerSettings).some((value) => value !== null && value !== undefined && value !== "")
      ? routerSettings
      : undefined;

  return {
    kind: "ok",
    endpoint: input.keyOwner === "service_account" ? "service_account" : "standard",
    payload: {
      ...submittedValues,
      ...(typeof values.allowed_ips === "string" && {
        allowed_ips: ipEntriesFromText(values.allowed_ips),
      }),
      ...(values.organization_id === null && { organization_id: undefined }),
      ...(values.project_id === null && { project_id: undefined }),
      ...(input.keyOwner === "you" && { user_id: input.userID }),
      ...(input.autoRotationEnabled && { auto_rotate: true, rotation_interval: input.rotationInterval }),
      duration: !duration || (duration as string).trim() === "" ? null : duration,
      metadata: buildMetadataJson(values, input),
      ...(Object.keys(input.modelAliases).length > 0 && { aliases: JSON.stringify(input.modelAliases) }),
      ...(configuredRouterSettings && { router_settings: configuredRouterSettings }),
      ...(validWindows.length > 0 && { budget_limits: validWindows }),
      ...(Object.keys(tag_rpm_limit).length > 0 && { tag_rpm_limit }),
      ...(Object.keys(model_tpm_limit).length > 0 && { model_tpm_limit }),
      ...(Object.keys(model_rpm_limit).length > 0 && { model_rpm_limit }),
      ...(Object.keys(input.budgetFallbacks).length > 0 && { budget_fallbacks: input.budgetFallbacks }),
      ...(Object.keys(input.modelMaxBudget).length > 0 && { model_max_budget: input.modelMaxBudget }),
      ...(values.budget_duration === NEVER_RESETS_BUDGET_DURATION && { budget_duration: null }),
    },
  };
};
