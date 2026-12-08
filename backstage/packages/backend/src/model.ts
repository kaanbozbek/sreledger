import { readFileSync } from "node:fs";

export type Definition = {
  description: string;
  id: string;
  name: string;
  category: string;
  weight: number;
  remediation: string;
};
export type Evidence = { source: string; evidence: string; reason?: string };
/** Every check the platform supports; a profile picks from these. */
export const definitions: Definition[] = JSON.parse(
  readFileSync(process.env.LAB_CHECKS || "/lab/rules/checks.json", "utf8"),
);
const catalog = new Map(definitions.map((d) => [d.id, d]));

export type ProfileSnapshot = {
  id: string;
  version: string;
  checks: { id: string; weight: number }[];
  gates: string[];
  bands: { gold: number; silver: number; bronze: number };
  maxAgeSeconds: number;
};

/**
 * The scoring model used before profiles existed. Rows stored without a
 * profile snapshot keep exactly this meaning (reliability/profiles/banking-demo.yaml).
 */
export const LEGACY_CHECKS = [
  "metrics", "scrape", "rate", "errors", "histogram", "logs", "alert",
  "slo", "sli", "objective", "budget", "health",
  "timeout", "retry", "breaker", "latencyTest", "failureTest",
  "ready", "resources", "healthcheck", "shutdown",
  "owner", "runbook", "dependencies", "criticality",
  "rto", "rpo", "procedure", "recovery",
];
export const legacyProfile: ProfileSnapshot = {
  id: "banking-demo",
  version: "1.0.0",
  checks: LEGACY_CHECKS.map((id) => ({ id, weight: catalog.get(id)?.weight ?? 0 })),
  gates: ["owner", "slo", "objective", "timeout", "breaker", "failureTest", "latencyTest"],
  bands: { gold: 90, silver: 75, bronze: 50 },
  maxAgeSeconds: 150,
};

export const retrieverId = "bankingReliability";
export const collectorUrl = process.env.RELIABILITY_COLLECTOR_URL || "http://collector:8000";
/** Empty outside demo mode: no route can reach a fault-injection controller. */
export const controlUrl = process.env.RELIABILITY_CONTROL_URL || "";
export const maxAge = legacyProfile.maxAgeSeconds * 1000;

export type Capability = {
  id: string;
  label: string;
  status: string;
  checks: string[];
  measured: number;
  reason: string | null;
};
export type Signals = {
  notes: Record<string, Evidence>;
  operator?: string | null;
  availability?: number | null;
  budget?: number | null;
  target?: number | null;
  dependency?: string | null;
  criticality?: string | null;
  window?: string;
  profile?: ProfileSnapshot;
  capabilities?: Capability[];
  links?: Record<string, string>;
};
export type Snapshot = Signals & {
  owner: string;
  criticality: string;
  observed: string;
};
export type FactRow = {
  timestamp: string;
  facts: Record<string, number | string>;
};
export type Result = { check: { id: string }; result: boolean };

export function profileOf(row: FactRow): ProfileSnapshot {
  const context = JSON.parse(String(row.facts.context)) as Snapshot;
  return context.profile ?? legacyProfile;
}

export function score(row: FactRow, results: Result[], now = Date.now()) {
  const context: Snapshot = JSON.parse(String(row.facts.context));
  const profile = context.profile ?? legacyProfile;
  const limit = profile.maxAgeSeconds * 1000;
  const age = now - Date.parse(context.observed);
  const fresh = age >= 0 && age <= limit;
  const used = profile.checks.map((c) => ({
    ...(catalog.get(c.id) ?? {
      id: c.id,
      name: c.id,
      category: "Other",
      description: "",
      remediation: "",
    }),
    weight: c.weight,
  }));
  const checks = used.map((def) => {
    const fact = row.facts[def.id];
    const result = results.find((r) => r.check.id === def.id);
    const note: Evidence = context.notes[def.id] || {
      source: "collector",
      evidence: "No observation",
    };
    let status = "UNKNOWN";
    if (fresh && result && typeof result.result === "boolean") {
      if (fact === -2) status = "N/A";
      if (fact === 0 || fact === 1) status = result.result ? "PASS" : "FAIL";
    }
    const { reason: noted, ...shown } = note;
    return {
      ...def,
      ...shown,
      status,
      evaluated: row.timestamp,
      reason:
        status === "FAIL"
          ? note.evidence
          : status === "UNKNOWN"
            ? fresh
              ? noted || "Evidence or engine result unavailable"
              : "Assessment expired"
            : status === "N/A"
              ? noted || note.evidence
              : null,
    };
  });
  const categories: Record<string, number> = {};
  let points = 0,
    covered = 0,
    total = 0;
  for (const category of new Set(used.map((d) => d.category))) {
    const items = checks.filter((c) => c.category === category);
    const weight = items.reduce((n, c) => n + c.weight, 0);
    const applicable = items.filter((c) => c.status !== "N/A");
    const possible = applicable.reduce((n, c) => n + c.weight, 0);
    if (!possible) continue;
    const earned = applicable.reduce(
      (n, c) => n + (c.status === "PASS" ? c.weight : 0),
      0,
    );
    const known = applicable.reduce(
      (n, c) => n + (c.status !== "UNKNOWN" ? c.weight : 0),
      0,
    );
    categories[category] = Math.round((100 * earned) / possible);
    points += (weight * earned) / possible;
    covered += (weight * known) / possible;
    total += weight;
  }
  const exact = total ? (100 * points) / total : 0;
  const gateFailures = profile.gates.filter(
    (id) => checks.find((c) => c.id === id)?.status !== "PASS",
  );
  const { gold, silver, bronze } = profile.bands;
  const maturity =
    exact >= gold && !gateFailures.length
      ? "Gold"
      : exact >= silver
        ? "Silver"
        : exact >= bronze
          ? "Bronze"
          : "Critical";
  return {
    owner: context.owner,
    criticality: context.criticality,
    dependency: context.dependency,
    availability: fresh ? context.availability : null,
    budget: fresh ? context.budget : null,
    target: context.target,
    window: context.window ?? "2m",
    timestamp: row.timestamp,
    score: Math.floor(exact * 10 + 1e-8) / 10,
    coverage: total ? Math.round((100 * covered) / total) : 0,
    categories,
    maturity,
    gateFailures,
    gates: profile.gates,
    profile: {
      id: profile.id,
      version: profile.version,
      bands: profile.bands,
      maxAgeSeconds: profile.maxAgeSeconds,
    },
    capabilities: context.capabilities ?? null,
    links: context.links ?? {},
    checks,
  };
}
