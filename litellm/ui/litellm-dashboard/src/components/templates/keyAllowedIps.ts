const stringEntries = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

export interface AllowedIpsSource {
  readonly allowed_ips?: readonly string[] | null;
  readonly metadata?: Readonly<Record<string, unknown>> | null;
}

export const storedAllowedIps = (key: AllowedIpsSource): readonly string[] => {
  const column = stringEntries(key.allowed_ips);
  return column.length > 0 ? column : stringEntries(key.metadata?.allowed_ips);
};

export const withoutAllowedIps = <T extends Readonly<Record<string, unknown>> | null | undefined>(
  metadata: T,
): T | Record<string, unknown> => {
  if (metadata == null) return metadata;
  const { allowed_ips: _omitted, ...rest } = metadata;
  return rest;
};
