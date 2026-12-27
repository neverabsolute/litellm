import { describe, expect, it } from "vitest";

import { hasRateLimits, keyRateLimits, stringList, unsetSections } from "./keyOverviewSections";

describe("keyRateLimits", () => {
  it("merges per-model request and token limits into one row per model", () => {
    const limits = keyRateLimits({
      metadata: {
        model_rpm_limit: { "claude-sonnet-5-5": 120, "gpt-6.1-sol": 60 },
        model_tpm_limit: { "claude-sonnet-5-5": 400000, "gpt-6-astra": 80000 },
      },
    });

    expect(limits.perModel).toEqual([
      { model: "claude-sonnet-5-5", rpm: 120, tpm: 400000 },
      { model: "gpt-6.1-sol", rpm: 60, tpm: null },
      { model: "gpt-6-astra", rpm: null, tpm: 80000 },
    ]);
  });

  it("reads per-tag request limits and drops values that are not numbers", () => {
    const limits = keyRateLimits({ metadata: { tag_rpm_limit: { "batch-jobs": 20, broken: "x", eval: 5 } } });

    expect(limits.perTag).toEqual([
      { tag: "batch-jobs", rpm: 20 },
      { tag: "eval", rpm: 5 },
    ]);
  });

  it("treats null and missing key-level limits as no limit", () => {
    const limits = keyRateLimits({ rpm_limit: null, tpm_limit: 2000000, max_parallel_requests: 0 });

    const expected = { rpm: null, tpm: 2000000, tpd: null, parallel: 0 };
    expect(limits).toMatchObject(expected);
  });
});

describe("hasRateLimits", () => {
  it("is false for a key with no limits at all", () => {
    expect(hasRateLimits(keyRateLimits({ metadata: {} }))).toBe(false);
  });

  it("is true when only a per-tag limit is set", () => {
    expect(hasRateLimits(keyRateLimits({ metadata: { tag_rpm_limit: { eval: 5 } } }))).toBe(true);
  });

  it("counts a zero limit as set", () => {
    expect(hasRateLimits(keyRateLimits({ max_parallel_requests: 0 }))).toBe(true);
  });
});

describe("stringList", () => {
  it("keeps only non-empty strings", () => {
    expect(stringList(["a", "", 3, null, "b"])).toEqual(["a", "b"]);
    expect(stringList("a")).toEqual([]);
  });
});

describe("unsetSections", () => {
  const empty = {
    rateLimits: keyRateLimits({}),
    loggingCount: 0,
    disabledCallbacks: [],
  };

  it("lists every section for a key with nothing configured", () => {
    expect(unsetSections(empty)).toEqual(["rateLimits", "logging"]);
  });

  it("treats logging as set when only callbacks are turned off", () => {
    expect(unsetSections({ ...empty, disabledCallbacks: ["OpenTelemetry"] })).not.toContain("logging");
  });
});
