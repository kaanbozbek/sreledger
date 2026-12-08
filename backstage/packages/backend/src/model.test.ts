import assert from "node:assert/strict";
import { test } from "node:test";
import { definitions, legacyProfile, ProfileSnapshot, score } from "./model";

const legacy = definitions.filter((d) =>
  legacyProfile.checks.some((c) => c.id === d.id),
);

function fixture(
  values: Record<string, number> = {},
  age = 0,
  extra: Record<string, unknown> = {},
) {
  const timestamp = new Date(Date.now() - age).toISOString();
  const facts = {
    ...Object.fromEntries(definitions.map((d) => [d.id, 1])),
    ...values,
    context: JSON.stringify({
      observed: timestamp,
      owner: "test",
      criticality: "tier-1",
      notes: {},
      ...extra,
    }),
  };
  const results = definitions.map((d) => ({
    check: { id: d.id },
    result: (facts as Record<string, unknown>)[d.id] === 1,
  }));
  return { row: { timestamp, facts }, results };
}
test("category weights sum to 100 and all evidenced checks earn Gold", () => {
  assert.equal(
    legacy.reduce((sum, d) => sum + d.weight, 0),
    100,
  );
  assert.equal(legacyProfile.checks.length, 29);
  const { row, results } = fixture();
  assert.equal(score(row, results).score, 100);
  assert.equal(score(row, results).maturity, "Gold");
  assert.equal(score(row, results).checks.length, 29);
});
test("unknown costs points and coverage, N/A normalizes within category", () => {
  const { row, results } = fixture({ rpo: -2, timeout: -1 });
  const s = score(row, results);
  assert.equal(s.score, 96);
  assert.equal(s.coverage, 96);
  assert.equal(s.maturity, "Silver");
});
test("JSON engine result determines pass, gate caps the band", () => {
  const { row, results } = fixture();
  results.find((r) => r.check.id === "slo")!.result = false;
  const s = score(row, results);
  assert.equal(s.score, 95);
  assert.equal(s.maturity, "Silver");
  assert.deepEqual(s.gateFailures, ["slo"]);
});
test("stale or missing engine results never earn points", () => {
  const { row, results } = fixture({}, 180000);
  assert.equal(score(row, results).score, 0);
  const fresh = fixture();
  assert.equal(score(fresh.row, []).coverage, 0);
});
test("bands use unrounded weighted score", () => {
  const { row, results } = fixture(
    Object.fromEntries(
      legacy
        .filter((d) => d.category === "Observability")
        .map((d) => [d.id, 0]),
    ),
  );
  assert.equal(score(row, results).score, 75);
  assert.equal(score(row, results).maturity, "Silver");
});

const basics: ProfileSnapshot = {
  id: "service-basics",
  version: "1.0.0",
  checks: [
    { id: "health", weight: 10 },
    { id: "scrape", weight: 10 },
    { id: "rpo", weight: 5 },
  ],
  gates: ["health"],
  bands: { gold: 95, silver: 80, bronze: 40 },
  maxAgeSeconds: 60,
};

test("a stored profile snapshot decides checks, weights, gates and bands", () => {
  const { row, results } = fixture({}, 0, { profile: basics });
  const s = score(row, results);
  assert.deepEqual(
    s.checks.map((c) => c.id),
    ["health", "scrape", "rpo"],
  );
  assert.equal(s.score, 100);
  assert.deepEqual(s.profile, {
    id: "service-basics",
    version: "1.0.0",
    bands: basics.bands,
    maxAgeSeconds: 60,
  });
  const lower = fixture({ scrape: -1 }, 0, { profile: basics });
  const t = score(lower.row, lower.results);
  // scrape is its own category (Observability): 15 of 25 points remain.
  assert.equal(t.score, 60);
  assert.equal(t.coverage, 60);
  assert.equal(t.maturity, "Bronze");
});
test("profile max age expires the assessment", () => {
  const { row, results } = fixture({}, 90_000, { profile: basics });
  assert.equal(score(row, results).score, 0);
  assert.equal(score(row, results).checks[0].reason, "Assessment expired");
});
test("unknown and N/A carry the collector's reason", () => {
  const { row, results } = fixture({ scrape: -1, rpo: -2 }, 0, {
    profile: basics,
    notes: {
      scrape: { source: "Prometheus", evidence: "x", reason: "Prometheus unreachable" },
      rpo: { source: "configuration", evidence: "N/A: stateless", reason: "stateless" },
    },
  });
  const s = score(row, results);
  const by = (id: string) => s.checks.find((c) => c.id === id)!;
  assert.equal(by("scrape").status, "UNKNOWN");
  assert.equal(by("scrape").reason, "Prometheus unreachable");
  assert.equal(by("rpo").status, "N/A");
  assert.equal(by("rpo").reason, "stateless");
  assert.ok(!("reason" in by("health") && by("health").reason));
});
test("rows written before profiles existed keep the legacy meaning", () => {
  const { row, results } = fixture();
  const s = score(row, results);
  assert.equal(s.profile.id, "banking-demo");
  assert.equal(s.window, "2m");
  assert.deepEqual(s.gates, legacyProfile.gates);
});
