export interface ModelLimitRow {
  readonly model: string;
  readonly rpm: number | null;
  readonly tpm: number | null;
}

export interface TagLimitRow {
  readonly tag: string;
  readonly rpm: number;
}

export interface KeyRateLimits {
  readonly rpm: number | null;
  readonly tpm: number | null;
  readonly tpd: number | null;
  readonly parallel: number | null;
  readonly perModel: readonly ModelLimitRow[];
  readonly perTag: readonly TagLimitRow[];
}

export interface RateLimitSource {
  readonly rpm_limit?: number | null;
  readonly tpm_limit?: number | null;
  readonly tpd_limit?: number | null;
  readonly max_parallel_requests?: number | null;
  readonly metadata?: Readonly<Record<string, unknown>> | null;
}

export type UnsetSection = "rateLimits" | "logging";

export interface UnsetSource {
  readonly rateLimits: KeyRateLimits;
  readonly loggingCount: number;
  readonly disabledCallbacks: readonly string[];
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const finiteNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const numberEntries = (value: unknown): readonly (readonly [string, number])[] =>
  isRecord(value)
    ? Object.entries(value).flatMap(([name, limit]) => {
        const parsed = finiteNumber(limit);
        return parsed === null ? [] : [[name, parsed] as const];
      })
    : [];

export const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];

export const keyRateLimits = (key: RateLimitSource): KeyRateLimits => {
  const rpmByModel = new Map(numberEntries(key.metadata?.model_rpm_limit));
  const tpmByModel = new Map(numberEntries(key.metadata?.model_tpm_limit));
  const models = [...new Set([...rpmByModel.keys(), ...tpmByModel.keys()])];
  return {
    rpm: finiteNumber(key.rpm_limit),
    tpm: finiteNumber(key.tpm_limit),
    tpd: finiteNumber(key.tpd_limit),
    parallel: finiteNumber(key.max_parallel_requests),
    perModel: models.map((model) => ({
      model,
      rpm: rpmByModel.get(model) ?? null,
      tpm: tpmByModel.get(model) ?? null,
    })),
    perTag: numberEntries(key.metadata?.tag_rpm_limit).map(([tag, rpm]) => ({ tag, rpm })),
  };
};

export const hasRateLimits = (limits: KeyRateLimits): boolean =>
  [limits.rpm, limits.tpm, limits.tpd, limits.parallel].some((limit) => limit !== null) ||
  limits.perModel.length > 0 ||
  limits.perTag.length > 0;

export const unsetSections = (source: UnsetSource): readonly UnsetSection[] => {
  const checks: readonly (readonly [UnsetSection, boolean])[] = [
    ["rateLimits", !hasRateLimits(source.rateLimits)],
    ["logging", source.loggingCount === 0 && source.disabledCallbacks.length === 0],
  ];
  return checks.filter(([, unset]) => unset).map(([section]) => section);
};
