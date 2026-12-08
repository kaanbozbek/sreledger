/*
 * Reliability Engineering Lab.
 * Question: which service needs intervention, which evidence shows it, and
 * where do I watch the recovery happen?
 *
 * Built to stay usable with 1000+ services: search, faceted filters with
 * counts, a paged list, a "Checks" view that aggregates failures across the
 * fleet, and filters kept in the URL so every view can be linked.
 *
 * One colour scale everywhere (maturity, category scores, score bars):
 *   ok  >= 90 / Gold   info 75-89 / Silver   warn 50-74 / Bronze
 *   alert < 50 / Critical   none = not measured
 * Check status: PASS ok, FAIL alert, UNKNOWN none (dashed), N/A neutral.
 * Every coloured mark also carries its text.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from "@backstage/core-plugin-api";
import { Link, useSearchParams } from "react-router-dom";
import "./lab.css";

type Check = {
  description?: string;
  id: string;
  name: string;
  status: string;
  category: string;
  weight: number;
  source: string;
  evidence: string;
  reason: string | null;
  remediation: string;
  evaluated?: string;
};
type Service = {
  name: string;
  owner: string;
  criticality: string;
  score: number;
  maturity: string;
  coverage: number;
  availability: number | null;
  budget: number | null;
  target: number | null;
  timestamp: string;
  categories: Record<string, number>;
  checks: Check[];
  dependency: string;
  gateFailures: string[];
  history: { at: string; score: string }[];
  /** SLI window, gates and links come from the scoring profile and environment config. */
  window?: string;
  gates?: string[];
  profile?: { id: string; version: string };
  links?: { dashboard?: string };
};
type Phase = { availability: number | null; p95_ms: number | null; requests: number };
type Report = {
  id: string;
  scenario: string;
  status: string;
  service?: string;
  started?: string;
  ended: string;
  duration?: number;
  before?: Phase;
  during?: Phase;
  after?: Phase;
  reason?: string;
  success_criteria?: string;
};
type Chaos = {
  /** false in own-environment mode: every experiment route answers 403. */
  enabled?: boolean;
  active: { service: string; scenario: string } | null;
  scenarios: Record<string, { name: string; hypothesis: string }>;
  experiments: Record<string, Report[]>;
};
type SortKey = "risk" | "name" | "score" | "coverage" | "availability" | "budget";
type Sort = { key: SortKey; dir: 1 | -1 };
type Facets = { maturity: string[]; team: string[]; tier: string[]; health: string[] };
type Chip = [string, string, () => void];

const CATEGORIES = [
  "Observability",
  "Availability and SLO",
  "Resilience",
  "Production Readiness",
  "Ownership and Documentation",
  "Recovery Readiness",
];
const RANKS = ["Critical", "Bronze", "Silver", "Gold"];
const TONE: Record<string, string> = {
  Gold: "ok",
  Silver: "info",
  Bronze: "warn",
  Critical: "alert",
  PASS: "ok",
  FAIL: "alert",
  UNKNOWN: "none",
  "N/A": "neutral",
  STOPPED: "neutral",
  ERROR: "alert",
};
// Fallback gates for rows scored before profiles existed (banking-demo profile).
const GATES = ["owner", "slo", "objective", "timeout", "breaker", "failureTest", "latencyTest"];
const gatesOf = (s: Service) => s.gates ?? GATES;
const windowOf = (s: Service) => s.window ?? "2m";
const categoriesOf = (s: Service) => CATEGORIES.filter((c) => s.checks.some((x) => x.category === c));
const STATUS_ORDER: Record<string, number> = { FAIL: 0, UNKNOWN: 1, PASS: 2, "N/A": 3 };
const HEALTH: [string, string, (s: Service) => boolean][] = [
  ["slo", "SLO failing", (s) => s.checks.some((c) => c.id === "objective" && c.status === "FAIL")],
  ["nodata", "No availability data", (s) => s.availability == null],
  ["gates", "Gold gates open", (s) => s.gateFailures.length > 0],
  ["unknown", "Unknown evidence", (s) => s.checks.some((c) => c.status === "UNKNOWN")],
];
const PAGE = 50;

const band = (v: number) => (v >= 90 ? "ok" : v >= 75 ? "info" : v >= 50 ? "warn" : "alert");
const pct = (n: number | null | undefined) => (n == null ? "—" : (n * 100).toFixed(1) + "%");
const ms = (n: number | null | undefined) =>
  n == null ? "—" : (n >= 100 ? Math.round(n) : n.toFixed(1)) + " ms";
const time = (s: string) => new Date(s).toLocaleTimeString();
const when = (s: string) => {
  const d = new Date(s);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString()
    : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};
const ago = (s: string, now: number) => {
  const sec = Math.max(0, Math.round((now - Date.parse(s)) / 1000));
  if (sec < 90) return sec + " s ago";
  if (sec < 5400) return Math.round(sec / 60) + " min ago";
  return when(s);
};
const org = (s: string) => s.replace("group:default/", "");
const href = (n: string, tab?: string) =>
  "/reliability?service=" + encodeURIComponent(n) + (tab ? "&tab=" + tab : "");
const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <span className="badge" data-tone={TONE[value] ?? "neutral"}>
      {label ?? value}
    </span>
  );
}

function compare(a: Service, b: Service, sort: Sort) {
  const v = (s: Service): number | string => {
    switch (sort.key) {
      case "name":
        return s.name;
      case "score":
        return s.score;
      case "coverage":
        return s.coverage;
      case "availability":
        return s.availability ?? -1;
      case "budget":
        return s.budget ?? -1;
      default:
        return RANKS.indexOf(s.maturity) + s.score / 1000;
    }
  };
  const x = v(a),
    y = v(b);
  const d = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
  return d ? d * sort.dir : a.name.localeCompare(b.name);
}
const sortNames = (rows: Service[], sort: Sort) =>
  [...rows].sort((a, b) => compare(a, b, sort)).map((s) => s.name);

function Spark({ data, width, height, axis = false }: {
  data: Service["history"];
  width: number;
  height: number;
  axis?: boolean;
}) {
  const pts = data.slice(-120);
  if (pts.length < 2) return <span className="muted">Awaiting history</span>;
  const first = pts[0],
    last = pts[pts.length - 1];
  const values = pts.map((p) => Number(p.score));
  const pad = 2;
  const x = (i: number) => pad + (i / (pts.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - 2 - (v / 100) * (height - 4);
  const d = pts.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(Number(p.score)).toFixed(1)).join(" ");
  const delta = values[values.length - 1] - values[0];
  const label = `Score ${last.score}, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)} since ${time(first.at)}, range ${Math.min(...values)} to ${Math.max(...values)}`;
  return (
    <svg
      className={"spark" + (axis ? " axis" : "")}
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      width={axis ? undefined : width}
      height={height}
      preserveAspectRatio={axis ? "none" : undefined}
    >
      <title>{label}</title>
      {(axis ? [90, 75, 50] : []).map((b) => (
        <line key={b} className="grid" x1={0} x2={width} y1={y(b)} y2={y(b)} />
      ))}
      <path d={d} data-tone={band(values[values.length - 1])} />
    </svg>
  );
}

function Pager({ page, total, size, set }: { page: number; total: number; size: number; set: (p: number) => void }) {
  if (total <= size) return null;
  const pages = Math.ceil(total / size);
  return (
    <div className="pager">
      <span className="muted">
        {page * size + 1}–{Math.min(total, (page + 1) * size)} of {total}
      </span>
      <button className="ghost" aria-disabled={page === 0 || undefined} onClick={() => page > 0 && set(page - 1)}>
        Previous
      </button>
      <button
        className="ghost"
        aria-disabled={page >= pages - 1 || undefined}
        onClick={() => page < pages - 1 && set(page + 1)}
      >
        Next
      </button>
    </div>
  );
}

function ReportTable({ rows, names, showService = false }: {
  rows: Report[];
  names: Chaos["scenarios"];
  showService?: boolean;
}) {
  const [page, setPage] = useState(0);
  if (!rows.length)
    return <p className="empty">No experiments recorded yet. Results appear here after the first run.</p>;
  const shown = rows.slice(page * 20, page * 20 + 20);
  return (
    <>
      <div className="table-wrap">
        <table>
          <caption className="sr">
            Experiment results with success rate and p95 latency for baseline, fault and recovery
          </caption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2} className="sticky">
                Experiment
              </th>
              {showService && (
                <th scope="col" rowSpan={2}>
                  Service
                </th>
              )}
              <th scope="col" rowSpan={2}>
                Result
              </th>
              <th scope="col" rowSpan={2}>
                Finished
              </th>
              <th scope="col" rowSpan={2} className="num">
                Duration
              </th>
              <th scope="colgroup" colSpan={3} className="group">
                Success rate
              </th>
              <th scope="colgroup" colSpan={3} className="group">
                p95 latency
              </th>
            </tr>
            <tr>
              {["Baseline", "Fault", "Recovery", "Baseline", "Fault", "Recovery"].map((s, i) => (
                <th scope="col" key={i} className="num">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="sticky">{names[r.scenario]?.name ?? r.scenario}</td>
                {showService && (
                  <td>{r.service ? <Link to={href(r.service, "experiments")}>{r.service}</Link> : "—"}</td>
                )}
                <td title={r.success_criteria || r.reason || undefined}>
                  <Badge value={r.status} />
                  {r.scenario === "http500" && r.status === "PASS" && <span className="note">errors expected</span>}
                </td>
                <td className="nowrap">{when(r.ended)}</td>
                <td className="num">{r.duration ? r.duration + " s" : "—"}</td>
                {[r.before, r.during, r.after].map((p, i) => (
                  <td key={"a" + i} className="num">
                    {pct(p?.availability)}
                  </td>
                ))}
                {[r.before, r.during, r.after].map((p, i) => (
                  <td key={"l" + i} className="num">
                    {ms(p?.p95_ms)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((r) => r.scenario === "http500") && (
        <p className="footnote">
          HTTP 500 trials pass when the injected errors were visible and cleanup restored success. The service
          availability SLO can fail at the same time.
        </p>
      )}
      <Pager page={page} total={rows.length} size={20} set={setPage} />
    </>
  );
}

function Tabs({ tabs, value, set, label }: {
  tabs: [string, string][];
  value: string;
  set: (v: string) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!n) return;
    e.preventDefault();
    const j = (i + n + tabs.length) % tabs.length;
    set(tabs[j][0]);
    refs.current[j]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(([k, l], i) => (
        <button
          key={k}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          id={"tab-" + k}
          aria-selected={value === k}
          aria-controls={"panel-" + k}
          tabIndex={value === k ? 0 : -1}
          onClick={() => set(k)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Dashboard({ chaos = false }: { chaos?: boolean }) {
  const discovery = useApi(discoveryApiRef),
    api = useApi(fetchApiRef);
  const [params, setParams] = useSearchParams();
  const selected = params.get("service");
  const [data, setData] = useState<Service[]>([]),
    [state, setState] = useState<Chaos>(),
    [grafana, setGrafana] = useState<string | null>(null);
  const chaosEnabled = state?.enabled !== false;
  const windows = [...new Set(data.map(windowOf))];
  const windowsLabel = windows.length === 1 ? windows[0] : windows.length ? "per-service" : "—";
  const [loaded, setLoaded] = useState(false),
    [updated, setUpdated] = useState<number>(),
    [now, setNow] = useState(Date.now());
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null),
    pendingRef = useRef<string | null>(null),
    [feedback, setFeedback] = useState<{ key: string; text: string; ok: boolean }>();
  const [sort, setSort] = useState<Sort>({ key: "risk", dir: 1 }),
    sortRef = useRef(sort),
    [order, setOrder] = useState<string[]>([]);
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [target, setTarget] = useState(() => params.get("target") || "payment-service"),
    [scenario, setScenario] = useState("http500"),
    [seconds, setSeconds] = useState(30);
  const listQuery = useRef("");
  if (!selected && !chaos) listQuery.current = params.toString();

  const setParam = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!("page" in updates)) next.delete("page");
    setParams(next, { replace: true });
  };

  const request = useCallback(
    async (path: string, body?: object) => {
      const base = await discovery.getBaseUrl("reliability");
      const r = await api.fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 160));
      return r.json();
    },
    [api, discovery],
  );
  const load = useCallback(async () => {
    try {
      const [services, control, env] = await Promise.all([
        request("/overview") as Promise<Service[]>,
        request("/chaos") as Promise<Chaos>,
        (request("/status") as Promise<{ integrations?: { grafana?: { url?: string | null } } }>).catch(() => null),
      ]);
      setData(services);
      setState(control);
      setGrafana(env?.integrations?.grafana?.url ?? null);
      // Keep row order across background refreshes; only a new service set,
      // a sort change or a completed reassessment reorders rows.
      setOrder((prev) =>
        prev.length === services.length && services.every((s) => prev.includes(s.name))
          ? prev
          : sortNames(services, sortRef.current),
      );
      setError("");
      setUpdated(Date.now());
      return services;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setLoaded(true);
      setNow(Date.now());
    }
  }, [request]);
  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [load]);

  // One request at a time; the ref blocks a second click in the same tick.
  // Emergency stop may run while another action is pending.
  async function action(key: string, path: string, body: object, done: string, safety = false) {
    if (safety ? pendingRef.current === key : pendingRef.current) return;
    pendingRef.current = key;
    setPending(key);
    setFeedback(undefined);
    try {
      await request(path, body);
      const services = await load();
      if (services && path === "/refresh") setOrder(sortNames(services, sortRef.current));
      setFeedback({ key, ok: true, text: done + " · " + time(new Date().toISOString()) });
    } catch (e) {
      setFeedback({ key, ok: false, text: "Failed: " + (e instanceof Error ? e.message : String(e)) });
    } finally {
      if (pendingRef.current === key) pendingRef.current = null;
      setPending((p) => (p === key ? null : p));
    }
  }
  const lock = (key: string, blocked = false) => ({
    "aria-disabled": blocked || (pending !== null && pending !== key) || undefined,
    "aria-busy": pending === key || undefined,
  });
  const note = (key: string) => (
    <p className={"feedback" + (feedback?.key === key && !feedback.ok ? " bad" : "")} role="status">
      {feedback?.key === key ? feedback.text : ""}
    </p>
  );

  const [theme, setTheme] = useState<"system" | "light" | "dark">(() => {
    const t = localStorage.getItem("lab-theme");
    return t === "light" || t === "dark" ? t : "system";
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const dark = theme === "dark" || (theme === "system" && systemDark);
  const chooseTheme = (t: "system" | "light" | "dark") => {
    if (t === "system") localStorage.removeItem("lab-theme");
    else localStorage.setItem("lab-theme", t);
    setTheme(t);
  };

  const scenarioName = (k: string) => state?.scenarios[k]?.name ?? k;
  const byName = new Map(data.map((d) => [d.name, d]));
  const s = selected ? byName.get(selected) : undefined;

  /* ---------- Services (list) ---------- */
  function renderServices() {
    const q = (params.get("q") || "").toLowerCase();
    const f: Facets = {
      maturity: list(params.get("maturity")),
      team: list(params.get("team")),
      tier: list(params.get("tier")),
      health: list(params.get("health")),
    };
    const check = params.get("check");
    const view = params.get("view") === "checks" ? "checks" : "services";
    const page = Math.max(0, Number(params.get("page") || 0));
    const matches = (d: Service, skip?: keyof Facets) =>
      (!q || d.name.toLowerCase().includes(q) || org(d.owner).toLowerCase().includes(q)) &&
      (skip === "maturity" || !f.maturity.length || f.maturity.includes(d.maturity)) &&
      (skip === "team" || !f.team.length || f.team.includes(org(d.owner))) &&
      (skip === "tier" || !f.tier.length || f.tier.includes(d.criticality)) &&
      (skip === "health" || !f.health.length || f.health.every((h) => HEALTH.find(([k]) => k === h)?.[2](d))) &&
      (!check || d.checks.some((c) => c.id === check && (c.status === "FAIL" || c.status === "UNKNOWN")));
    const rows = order
      .map((n) => byName.get(n))
      .filter((d): d is Service => !!d)
      .filter((d) => matches(d));
    const inView = rows;
    const facet = (key: keyof Facets, values: (d: Service) => string[]) => {
      const counts = new Map<string, number>();
      for (const d of data) if (matches(d, key)) for (const v of values(d)) counts.set(v, (counts.get(v) || 0) + 1);
      return counts;
    };
    const toggle = (key: keyof Facets, v: string) => {
      const cur = f[key];
      setParam({ [key]: (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]).join(",") });
    };
    const healthName = (v: string) => HEALTH.find(([h]) => h === v)?.[1] ?? v;
    const chips: Chip[] = [];
    if (q) chips.push(["Search", q, () => setParam({ q: null })]);
    for (const k of Object.keys(f) as (keyof Facets)[])
      for (const v of f[k])
        chips.push([
          k === "health" ? "Health" : k === "tier" ? "Criticality" : k[0].toUpperCase() + k.slice(1),
          k === "health" ? healthName(v) : v,
          () => toggle(k, v),
        ]);
    if (check)
      chips.push([
        "Failing check",
        data[0]?.checks.find((c) => c.id === check)?.name ?? check,
        () => setParam({ check: null }),
      ]);
    const clearAll = () => setParams(new URLSearchParams(view === "checks" ? "view=checks" : ""), { replace: true });

    const facetGroup = (
      title: string,
      key: keyof Facets,
      counts: Map<string, number>,
      options: string[],
      label: (v: string) => string = (v) => v,
    ) => {
      const expanded = params.get("more") === key;
      const visible = expanded ? options : options.slice(0, 8);
      return (
        <fieldset className="facet" key={key}>
          <legend>{title}</legend>
          {visible.map((v) => (
            <label key={v} className="facet-row">
              <input type="checkbox" checked={f[key].includes(v)} onChange={() => toggle(key, v)} />
              <span className="facet-label">
                {key === "maturity" && <i className="dot" data-tone={TONE[v]} aria-hidden="true" />}
                {label(v)}
              </span>
              <span className="count">{counts.get(v) || 0}</span>
            </label>
          ))}
          {options.length > 8 && (
            <button className="link" onClick={() => setParam({ more: expanded ? null : key })}>
              {expanded ? "Show fewer" : `Show all ${options.length}`}
            </button>
          )}
        </fieldset>
      );
    };

    const teams = [...new Set(data.map((d) => org(d.owner)))].sort();
    const tiers = [...new Set(data.map((d) => d.criticality))].sort();
    const objectives = inView.flatMap((d) => d.checks.filter((c) => c.id === "objective" && c.status !== "UNKNOWN"));
    const met = objectives.filter((c) => c.status === "PASS").length;
    const mean = (k: "score" | "coverage") =>
      inView.length ? (inView.reduce((n, d) => n + d[k], 0) / inView.length).toFixed(1) : "—";
    const rankCount = (r: string) => inView.filter((d) => d.maturity === r).length;

    const header = (key: SortKey, label: string, cls = "") => (
      <th scope="col" className={cls} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
        <button
          className="sort"
          onClick={() => {
            const next: Sort = { key, dir: sort.key === key ? (sort.dir === 1 ? -1 : 1) : 1 };
            sortRef.current = next;
            setSort(next);
            setOrder(sortNames(data, next));
          }}
        >
          {label}
          <span aria-hidden="true" className="arrow">
            {sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : "↕"}
          </span>
        </button>
      </th>
    );

    // Fleet-wide aggregation for the Checks view.
    // Union of every profile's checks, so services on different profiles all appear.
    const checkRows = [...new Map(data.flatMap((d) => d.checks).map((c) => [c.id, c])).values()]
      .map((c0) => {
        const st: Record<string, number> = { PASS: 0, FAIL: 0, UNKNOWN: 0, "N/A": 0 };
        for (const d of inView) {
          const c = d.checks.find((x) => x.id === c0.id);
          if (c) st[c.status] = (st[c.status] || 0) + 1;
        }
        return { c: c0, st, open: st.FAIL + st.UNKNOWN };
      })
      .sort((a, b) => b.open * b.c.weight - a.open * a.c.weight || a.c.name.localeCompare(b.c.name));

    return (
      <>
        <div className="summary">
          <section className="card dist" aria-labelledby="h-dist">
            <div className="card-head">
              <h2 id="h-dist">Maturity</h2>
              <span className="muted">{inView.length} services in view</span>
            </div>
            <div className="stack" role="img" aria-label={RANKS.map((r) => `${r} ${rankCount(r)}`).join(", ")}>
              {RANKS.map((r) => (rankCount(r) ? <span key={r} data-tone={TONE[r]} style={{ flexGrow: rankCount(r) }} /> : null))}
              {!inView.length && <span data-tone="none" style={{ flexGrow: 1 }} />}
            </div>
            <div className="legend-row">
              {RANKS.map((r) => (
                <button key={r} className="legend-btn" aria-pressed={f.maturity.includes(r)} onClick={() => toggle("maturity", r)}>
                  <i className="dot" data-tone={TONE[r]} aria-hidden="true" />
                  {r}
                  <b>{rankCount(r)}</b>
                </button>
              ))}
            </div>
          </section>
          <section className="card kpi" aria-label="Mean maturity score">
            <span className="kpi-label">Mean maturity score</span>
            <strong>{mean("score")}</strong>
            <span className="muted">of 100</span>
          </section>
          <section className="card kpi" aria-label="SLOs met">
            <span className="kpi-label">SLOs met</span>
            <strong data-tone={objectives.length && met < objectives.length ? "alert" : undefined}>
              {objectives.length ? `${met} / ${objectives.length}` : "—"}
            </strong>
            <span className="muted">
              {objectives.length ? "measurable" : "none measurable"} · {windowsLabel} window
            </span>
          </section>
          <section className="card kpi" aria-label="Evidence coverage">
            <span className="kpi-label">Evidence coverage</span>
            <strong>{mean("coverage")}%</strong>
            <span className="muted">of check weight observed</span>
          </section>
        </div>

        <div className="filter-bar">
          <button
            className="secondary"
            aria-expanded={filtersOpen}
            aria-controls="facets"
            onClick={() => setFiltersOpen((o) => !o)}
          >
            {filtersOpen ? "Hide filters" : "Show filters"}
            {chips.length > 0 && ` · ${chips.length} active`}
          </button>
        </div>
        <div className="explorer">
          <aside id="facets" className="facets card" aria-label="Filters" data-open={filtersOpen || undefined}>
            <div className="facets-head">
              <span>Filters</span>
              {chips.length > 0 && (
                <button className="link" onClick={clearAll}>
                  Clear all
                </button>
              )}
            </div>
            {facetGroup("Maturity", "maturity", facet("maturity", (d) => [d.maturity]), [...RANKS].reverse())}
            {facetGroup(
              "Health",
              "health",
              facet("health", (d) => HEALTH.filter(([, , t]) => t(d)).map(([k]) => k)),
              HEALTH.map(([k]) => k),
              healthName,
            )}
            {facetGroup("Team", "team", facet("team", (d) => [org(d.owner)]), teams)}
            {facetGroup("Criticality", "tier", facet("tier", (d) => [d.criticality]), tiers)}
          </aside>

          <section className="card results" aria-labelledby="h-services">
            <div className="results-head">
              <h2 id="h-services">Services</h2>
              <Tabs
                label="View"
                tabs={[
                  ["services", `Services · ${rows.length}`],
                  ["checks", "Checks"],
                ]}
                value={view}
                set={(v) => setParam({ view: v === "checks" ? "checks" : null })}
              />
            </div>
            <div className="toolbar">
              <label className="search">
                <span className="sr">Search services</span>
                <input
                  type="search"
                  name="q"
                  placeholder="Search services or teams…"
                  value={params.get("q") || ""}
                  onChange={(e) => setParam({ q: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <span className="muted" aria-live="polite">
                {rows.length} of {data.length} services
              </span>
            </div>
            {chips.length > 0 && (
              <ul className="chips" aria-label="Active filters">
                {chips.map(([k, v, rm]) => (
                  <li key={k + v}>
                    <span className="muted">{k}:</span> {v}
                    <button className="chip-x" aria-label={`Remove filter ${k} ${v}`} onClick={rm}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {view === "services" ? (
              <div id="panel-services" role="tabpanel" aria-labelledby="tab-services">
                <div className="table-wrap">
                  <table className="services">
                    <caption className="sr">Services with maturity, score, category scorecard, availability and trend</caption>
                    <thead>
                      <tr>
                        {header("name", "Service", "sticky")}
                        <th scope="col">Maturity</th>
                        {header("score", "Score", "num")}
                        <th scope="col">Scorecard</th>
                        {header("availability", "Availability", "num")}
                        {header("budget", "Budget used", "num")}
                        <th scope="col" className="num">
                          Gold gates
                        </th>
                        <th scope="col">Score trend</th>
                        <th scope="col">Assessed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(page * PAGE, page * PAGE + PAGE).map((d) => (
                        <tr key={d.name}>
                          <td className="sticky">
                            <Link className="svc" to={href(d.name)}>
                              {d.name}
                            </Link>
                            <span className="sub">
                              {org(d.owner)} · {d.criticality}
                            </span>
                          </td>
                          <td>
                            <Badge value={d.maturity} />
                          </td>
                          <td className="num">
                            <span className="score">
                              <b>{d.score.toFixed(1)}</b>
                              <span className="meter" aria-hidden="true">
                                <span data-tone={band(d.score)} style={{ width: d.score + "%" }} />
                              </span>
                            </span>
                          </td>
                          <td>
                            <span className="cells">
                              {categoriesOf(d).map((c) => {
                                const items = d.checks.filter((x) => x.category === c && x.status !== "N/A");
                                const measured = items.some((x) => x.status === "PASS" || x.status === "FAIL");
                                const v = d.categories[c] ?? 0;
                                const txt = `${c}: ${measured ? v + "%" : "not measured"}`;
                                return (
                                  <span key={c} className="cell" data-tone={measured ? band(v) : "none"} title={txt}>
                                    <span className="sr">{txt}</span>
                                  </span>
                                );
                              })}
                            </span>
                          </td>
                          <td className="num">
                            {d.availability == null ? <span className="muted">No data</span> : pct(d.availability)}
                          </td>
                          <td className="num">
                            {d.budget == null ? (
                              <span className="muted">—</span>
                            ) : (
                              <span data-tone={d.budget > 1 ? "alert" : undefined}>{pct(d.budget)}</span>
                            )}
                          </td>
                          <td
                            className="num"
                            title={
                              d.gateFailures.map((g) => d.checks.find((c) => c.id === g)?.name ?? g).join(", ") ||
                              "All gates passed"
                            }
                          >
                            {d.gateFailures.length ? `${d.gateFailures.length} open` : <span className="muted">0</span>}
                          </td>
                          <td>
                            <Spark data={d.history} width={88} height={22} />
                          </td>
                          <td className="muted nowrap">{ago(d.timestamp, now)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.length && <p className="empty">Waiting for the first Tech Insights evaluation.</p>}
                {!!data.length && !rows.length && (
                  <p className="empty">
                    No services match these filters.{" "}
                    <button className="link" onClick={clearAll}>
                      Clear all filters
                    </button>
                  </p>
                )}
                <Pager page={page} total={rows.length} size={PAGE} set={(p) => setParam({ page: p ? String(p) : null })} />
              </div>
            ) : (
              <div id="panel-checks" role="tabpanel" aria-labelledby="tab-checks">
                <div className="table-wrap">
                  <table>
                    <caption className="sr">Checks across the services in view, most points at stake first</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="sticky">
                          Check
                        </th>
                        <th scope="col">Category</th>
                        <th scope="col" className="num">
                          Points
                        </th>
                        <th scope="col">Results across services</th>
                        <th scope="col" className="num">
                          Open
                        </th>
                        <th scope="col">
                          <span className="sr">Action</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {checkRows.map(({ c, st, open }) => (
                        <tr key={c.id}>
                          <td className="sticky">
                            <b>{c.name}</b>
                            {data.some((d) => gatesOf(d).includes(c.id)) && <span className="tag">Gold gate</span>}
                          </td>
                          <td className="muted">{c.category}</td>
                          <td className="num">{c.weight}</td>
                          <td>
                            <span
                              className="stack small"
                              role="img"
                              aria-label={`${st.PASS} PASS, ${st.FAIL} FAIL, ${st.UNKNOWN} UNKNOWN, ${st["N/A"]} N/A`}
                            >
                              {(["FAIL", "UNKNOWN", "PASS", "N/A"] as const).map((k) =>
                                st[k] ? <span key={k} data-tone={TONE[k]} style={{ flexGrow: st[k] }} /> : null,
                              )}
                            </span>
                            <span className="stack-text">
                              {st.FAIL} FAIL · {st.UNKNOWN} UNKNOWN · {st.PASS} PASS{st["N/A"] ? ` · ${st["N/A"]} N/A` : ""}
                            </span>
                          </td>
                          <td className="num">{open ? <b data-tone="alert">{open}</b> : <span className="muted">0</span>}</td>
                          <td>
                            {open > 0 && (
                              <button className="ghost" onClick={() => setParam({ check: c.id, view: null })}>
                                Show {open} {open === 1 ? "service" : "services"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </>
    );
  }

  /* ---------- Service page ---------- */
  function renderService(sv: Service) {
    const tab = params.get("tab") || "overview";
    const runs = state?.experiments[sv.name] || [];
    const gates = gatesOf(sv).map((id) => sv.checks.find((c) => c.id === id)).filter((c): c is Check => !!c);
    const open = gates.filter((c) => sv.gateFailures.includes(c.id));
    const nextBand = (
      [
        ["Bronze", 50],
        ["Silver", 75],
        ["Gold", 90],
      ] as [string, number][]
    ).find(([, at]) => sv.score < at);
    const capped = sv.score >= 90 && sv.maturity !== "Gold";
    const metrics = sv.checks.find((c) => c.id === "metrics");
    const sli = sv.checks.find((c) => c.id === "sli");
    const attention = sv.checks
      .filter((c) => c.status === "FAIL" || c.status === "UNKNOWN")
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.weight - a.weight);
    const statusFilter = params.get("status") || "";
    const counts = (st: string) => sv.checks.filter((c) => c.status === st).length;
    const values = sv.history.map((h) => Number(h.score));
    return (
      <>
        <div className="entity-head">
          <div className="entity-title">
            <h1>{sv.name}</h1>
            <Badge value={sv.maturity} />
          </div>
          <ul className="tags" aria-label="Service attributes">
            <li>
              <span>team</span>
              {org(sv.owner)}
            </li>
            <li>
              <span>tier</span>
              {sv.criticality}
            </li>
            <li>
              <span>depends on</span>
              <Link to={href(sv.dependency)}>{sv.dependency}</Link>
            </li>
            <li>
              <span>assessed</span>
              {ago(sv.timestamp, now)}
            </li>
          </ul>
          <div className="entity-actions">
            {sv.links?.dashboard && (
              <a className="btn" href={sv.links.dashboard}>
                Live service health ↗
              </a>
            )}
            <Link className="btn" to={"/catalog/default/component/" + sv.name}>
              Catalog relations
            </Link>
            {chaosEnabled && (
              <Link className="btn" to={"/chaos?target=" + encodeURIComponent(sv.name)}>
                Run experiment
              </Link>
            )}
          </div>
        </div>
        {metrics?.status === "FAIL" && (
          <div className="banner warn" role="note">
            <b>No telemetry.</b> Prometheus endpoint check failed (<code>{metrics.evidence}</code>). Availability, error
            budget and the live health dashboard stay empty until the service exposes /metrics.
          </div>
        )}
        <Tabs
          label="Service sections"
          tabs={[
            ["overview", "Overview"],
            ["scorecard", `Scorecard · ${attention.length} open`],
            ["experiments", `Experiments · ${runs.length}`],
          ]}
          value={tab}
          set={(v) => setParam({ tab: v === "overview" ? null : v, status: null })}
        />
        {tab === "overview" && (
          <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
            <div className="kpis">
              <section className="card kpi" aria-label="Maturity score">
                <span className="kpi-label">Maturity score</span>
                <strong>
                  {sv.score.toFixed(1)}
                  <small> / 100</small>
                </strong>
                <span className="muted">
                  {capped
                    ? `Capped at ${sv.maturity} by ${open.length} Gold ${open.length === 1 ? "gate" : "gates"}`
                    : sv.maturity === "Gold"
                      ? "Gold · all gates passed"
                      : nextBand
                        ? `${(nextBand[1] - sv.score).toFixed(1)} pts to ${nextBand[0]}`
                        : `Gold needs all ${gates.length} gates`}
                </span>
              </section>
              <section className="card kpi" aria-label="Availability">
                <span className="kpi-label">Availability · {windowOf(sv)} window</span>
                <strong
                  data-tone={
                    sv.availability != null && sv.target != null && sv.availability < sv.target ? "alert" : undefined
                  }
                >
                  {sv.availability == null ? "No data" : pct(sv.availability)}
                </strong>
                <span className="muted">
                  {sv.availability == null ? sli?.reason || "SLI not measured" : "target " + pct(sv.target)}
                </span>
              </section>
              <section className="card kpi" aria-label="Error budget used">
                <span className="kpi-label">Error budget used</span>
                <strong data-tone={sv.budget != null && sv.budget > 1 ? "alert" : undefined}>{pct(sv.budget)}</strong>
                <span className="muted">{sv.budget == null ? "needs a measured SLI" : `of the ${windowOf(sv)} budget`}</span>
              </section>
              <section className="card kpi" aria-label="Evidence coverage">
                <span className="kpi-label">Evidence coverage</span>
                <strong>{sv.coverage}%</strong>
                <span className="muted">of check weight observed</span>
              </section>
            </div>
            <div className="grid-2">
              <section className="card" aria-labelledby="h-history">
                <div className="card-head">
                  <h2 id="h-history">Score history</h2>
                  {values.length > 1 && (
                    <span className="muted">
                      since {time(sv.history[0].at)} · range {Math.min(...values).toFixed(1)}–
                      {Math.max(...values).toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="chart">
                  <Spark data={sv.history} width={600} height={140} axis />
                  <ul className="y-axis" aria-hidden="true">
                    <li style={{ top: "10%" }}>90 · Gold</li>
                    <li style={{ top: "25%" }}>75 · Silver</li>
                    <li style={{ top: "50%" }}>50 · Bronze</li>
                  </ul>
                </div>
              </section>
              <section className="card" aria-labelledby="h-gates">
                <div className="card-head">
                  <h2 id="h-gates">Gold gates</h2>
                  <span className="muted">
                    {gates.length - open.length} of {gates.length} passed
                  </span>
                </div>
                <ul className="rows">
                  {gates.map((c) => (
                    <li key={c.id}>
                      <Badge value={c.status} />
                      <Link to={href(sv.name, "scorecard") + "#check-" + c.id}>{c.name}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="grid-2">
              <section className="card" aria-labelledby="h-cats">
                <div className="card-head">
                  <h2 id="h-cats">Categories</h2>
                </div>
                <ul className="bars">
                  {categoriesOf(sv).map((c) => {
                    const items = sv.checks.filter((x) => x.category === c);
                    const measured = items.some((x) => x.status === "PASS" || x.status === "FAIL");
                    const v = sv.categories[c] ?? 0;
                    const st = (k: string) => items.filter((x) => x.status === k).length;
                    return (
                      <li key={c}>
                        <span className="bar-label">{c}</span>
                        <span className="meter wide" aria-hidden="true">
                          <span data-tone={measured ? band(v) : "none"} style={{ width: (measured ? v : 100) + "%" }} />
                        </span>
                        <span className="num bar-value">{measured ? v + "%" : "No data"}</span>
                        <span className="muted bar-meta">
                          {[st("FAIL") && `${st("FAIL")} FAIL`, st("UNKNOWN") && `${st("UNKNOWN")} UNKNOWN`]
                            .filter(Boolean)
                            .join(" · ") || "all passed"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
              <section className="card" aria-labelledby="h-attention">
                <div className="card-head">
                  <h2 id="h-attention">Needs attention</h2>
                  <span className="muted">{attention.length} open checks</span>
                </div>
                {!attention.length && <p className="empty">Every applicable check passed.</p>}
                <ul className="rows">
                  {attention.slice(0, 6).map((c) => (
                    <li key={c.id} className="attn">
                      <Badge value={c.status} />
                      <div>
                        <Link to={href(sv.name, "scorecard") + "#check-" + c.id}>{c.name}</Link>
                        <span className="muted"> · {c.weight} pts</span>
                        <p className="muted">{c.status === "UNKNOWN" && c.reason ? c.reason : c.remediation}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                {attention.length > 6 && (
                  <button className="link" onClick={() => setParam({ tab: "scorecard" })}>
                    View all {attention.length} in Scorecard
                  </button>
                )}
              </section>
            </div>
          </div>
        )}
        {tab === "scorecard" && (
          <section id="panel-scorecard" role="tabpanel" aria-labelledby="tab-scorecard" className="card">
            <div className="card-head">
              <h2>Assessment evidence</h2>
              <div className="seg" role="group" aria-label="Filter checks by status">
                {[
                  ["", `All ${sv.checks.length}`],
                  ["FAIL", `FAIL ${counts("FAIL")}`],
                  ["UNKNOWN", `UNKNOWN ${counts("UNKNOWN")}`],
                  ["PASS", `PASS ${counts("PASS")}`],
                  ["N/A", `N/A ${counts("N/A")}`],
                ].map(([k, l]) => (
                  <button key={k} aria-pressed={statusFilter === k} onClick={() => setParam({ status: k || null })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {categoriesOf(sv).map((cat) => {
              const items = sv.checks
                .filter((x) => x.category === cat && (!statusFilter || x.status === statusFilter))
                .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
              if (!items.length) return null;
              return (
                <div key={cat} className="check-group">
                  <h3>
                    {cat} <span className="muted">· {sv.categories[cat] ?? 0}%</span>
                  </h3>
                  <ul className="checks">
                    {items.map((x) => {
                      const key = sv.name + ":" + x.id;
                      const isOpen = openRows[key] ?? (x.status === "FAIL" || x.status === "UNKNOWN");
                      return (
                        <li key={x.id} id={"check-" + x.id} data-status={x.status}>
                          <button
                            className="check-row"
                            aria-expanded={isOpen}
                            onClick={() => setOpenRows((m) => ({ ...m, [key]: !isOpen }))}
                          >
                            <span className="chev" aria-hidden="true">
                              {isOpen ? "▾" : "▸"}
                            </span>
                            <Badge value={x.status} />
                            <span className="check-name">{x.name}</span>
                            {gatesOf(sv).includes(x.id) && <span className="tag">Gold gate</span>}
                            <span className="muted check-meta">
                              {x.weight} pts · {x.source} · {time(x.evaluated || sv.timestamp)}
                            </span>
                          </button>
                          {isOpen && (
                            <div className="check-body">
                              {x.description && <p>{x.description}</p>}
                              <p>
                                <span className="label">Evidence</span> <code>{x.evidence}</code>
                              </p>
                              {x.status === "UNKNOWN" && x.reason && (
                                <p>
                                  <span className="label">Missing</span> {x.reason}
                                </p>
                              )}
                              {x.status !== "PASS" && x.status !== "N/A" && (
                                <p>
                                  <span className="label">Fix</span> {x.remediation}
                                </p>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        )}
        {tab === "experiments" && (
          <section id="panel-experiments" role="tabpanel" aria-labelledby="tab-experiments" className="card">
            <div className="card-head">
              <h2>Chaos history</h2>
              <Link to={"/chaos?target=" + encodeURIComponent(sv.name)}>Run an experiment</Link>
            </div>
            <ReportTable rows={runs} names={state?.scenarios || {}} />
          </section>
        )}
      </>
    );
  }

  /* ---------- Chaos Lab ---------- */
  function renderChaos() {
    if (!chaosEnabled)
      return (
        <section className="card" aria-labelledby="h-off">
          <div className="card-head">
            <h2 id="h-off">Experiments are disabled in this environment</h2>
          </div>
          <p className="muted" style={{ padding: "0 16px 16px" }}>
            This installation is read-only. Fault injection, load and restarts exist only in the packaged demo and
            only against its demo services. Checks that need experiment evidence stay unknown unless the scoring
            profile leaves them out.
          </p>
        </section>
      );
    const services = Object.keys(state?.experiments || {});
    const active = state?.active;
    const hs = params.get("hs") || "",
      hr = params.get("hr") || "",
      hc = params.get("hc") || "";
    const runs = Object.entries(state?.experiments || {}).flatMap(([svc, rs]) => rs.map((r) => ({ ...r, service: svc })));
    const all = runs
      .filter((r) => (!hs || r.service === hs) && (!hr || r.status === hr) && (!hc || r.scenario === hc))
      .sort((a, b) => Date.parse(b.ended) - Date.parse(a.ended));
    const results = [...new Set(runs.map((r) => r.status))].sort();
    return (
      <>
        <div className="chaos-layout">
          <section className="card" aria-labelledby="h-run">
            <div className="card-head">
              <h2 id="h-run">Run an experiment</h2>
            </div>
            <div className="form-grid">
              <label className="field">
                <span>Target service</span>
                <select value={target} aria-label="Target service" onChange={(e) => setTarget(e.target.value)}>
                  {services.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <fieldset className="field">
                <legend>Duration</legend>
                <div className="seg">
                  {[4, 12, 30, 60].map((n) => (
                    <button key={n} aria-pressed={seconds === n} onClick={() => setSeconds(n)}>
                      {n} s
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
            <fieldset className="field">
              <legend>Scenario</legend>
              <div className="options">
                {Object.entries(state?.scenarios || {}).map(([k, v]) => (
                  <label key={k} className="option" data-checked={scenario === k || undefined}>
                    <input type="radio" name="scenario" value={k} checked={scenario === k} onChange={() => setScenario(k)} />
                    <span className="option-title">{v.name}</span>
                    <span className="option-text">{v.hypothesis}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="run-bar">
              <p id="run-plan">
                Inject <b>{scenarioName(scenario)}</b> into <b>{target}</b> for <b>{seconds} s</b>
                <span className="muted">
                  {" "}
                  · baseline and recovery ≈1.5 s each · eight failed probes abort latency, outage and load trials
                </span>
              </p>
              <button
                className="primary"
                aria-describedby="run-plan"
                {...lock("run", !!active)}
                onClick={() =>
                  !active &&
                  action("run", "/run", { service: target, scenario, seconds }, `Started ${scenarioName(scenario)} on ${target}`)
                }
              >
                {pending === "run" ? "Starting…" : "Run experiment"}
              </button>
            </div>
            {note("run")}
          </section>

          <div className="side">
            <section className="card" aria-labelledby="h-status">
              <div className="card-head">
                <h2 id="h-status">Status</h2>
                <span className={"live" + (active ? " running" : "")}>
                  <i aria-hidden="true" />
                  {active ? "Running" : "Idle"}
                </span>
              </div>
              <p className="muted">
                {active
                  ? `${scenarioName(active.scenario)} on ${active.service}`
                  : "No experiment running. One experiment runs at a time."}
              </p>
            </section>
            <section className="card danger-zone" aria-labelledby="h-safety">
              <div className="card-head">
                <h2 id="h-safety">Stop and restore</h2>
              </div>
              <div className="action-row">
                <button
                  className="danger"
                  aria-describedby="scope-stop"
                  aria-busy={pending === "stop" || undefined}
                  onClick={() => action("stop", "/stop", {}, "Stop requested · faults cleared where reachable", true)}
                >
                  {pending === "stop" ? "Stopping…" : "Emergency stop & restore"}
                </button>
                <p id="scope-stop" className="scope">
                  Active experiment · clears injected faults on every reachable service
                </p>
                {note("stop")}
              </div>
              <div className="action-row">
                <button
                  className="secondary"
                  aria-describedby="scope-reset"
                  {...lock("reset")}
                  onClick={() => action("reset", "/reset", {}, "Defaults restored · reassess to collect them")}
                >
                  {pending === "reset" ? "Restoring…" : "Restore all service defaults"}
                </button>
                <p id="scope-reset" className="scope">
                  All {services.length || 6} services · stops any experiment · restores original SLO profiles · history
                  kept
                </p>
                {note("reset")}
              </div>
            </section>
            <section className="card" aria-labelledby="h-config">
              <div className="card-head">
                <h2 id="h-config">SLO preset · {target}</h2>
              </div>
              <div className="btn-row">
                {["enable", "restore"].map((a) => (
                  <button
                    key={a}
                    className="secondary"
                    aria-describedby="scope-config"
                    {...lock("config-" + a)}
                    onClick={() =>
                      action(
                        "config-" + a,
                        "/config/" + target + "/" + a,
                        {},
                        (a === "enable" ? "SLO enabled" : "Profile restored") + " for " + target + " · reassess to collect it",
                      )
                    }
                  >
                    {pending === "config-" + a ? "Applying…" : a === "enable" ? "Enable SLO" : "Restore profile"}
                  </button>
                ))}
              </div>
              <p id="scope-config" className="scope">
                {target} only · Enable SLO sets its objective to 99% · Restore profile returns its checked-in SLO
              </p>
              {note("config-enable")}
              {note("config-restore")}
            </section>
          </div>
        </div>
        <section className="card" aria-labelledby="h-exp-history">
          <div className="card-head">
            <h2 id="h-exp-history">Experiment history</h2>
            <span className="muted">
              {all.length} of {runs.length} runs
            </span>
          </div>
          <div className="toolbar">
            <label className="field inline">
              <span>Service</span>
              <select value={hs} onChange={(e) => setParam({ hs: e.target.value })}>
                <option value="">All</option>
                {services.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="field inline">
              <span>Scenario</span>
              <select value={hc} onChange={(e) => setParam({ hc: e.target.value })}>
                <option value="">All</option>
                {Object.entries(state?.scenarios || {}).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field inline">
              <span>Result</span>
              <select value={hr} onChange={(e) => setParam({ hr: e.target.value })}>
                <option value="">All</option>
                {results.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
          </div>
          <ReportTable key={hs + hr + hc} rows={all} names={state?.scenarios || {}} showService />
        </section>
      </>
    );
  }

  let body: ReactNode;
  if (!loaded)
    body = (
      <section className="card loading" aria-busy="true">
        <p className="muted">Loading assessments…</p>
        <div className="skeleton" />
        <div className="skeleton" />
      </section>
    );
  else if (chaos) body = renderChaos();
  else if (selected)
    body = s ? (
      renderService(s)
    ) : (
      <p className="empty">
        {data.length ? `No assessment for ${selected}. ` : "Waiting for this service's first assessment. "}
        <Link to={"/reliability?" + listQuery.current}>Back to services</Link>
      </p>
    );
  else body = renderServices();

  const onService = !!(selected && !chaos);
  return (
    <main className="lab" data-theme={dark ? "dark" : "light"}>
      <div className="topbar">
        <nav aria-label="Reliability lab">
          <span className="product">Reliability</span>
          <Link to={"/reliability?" + listQuery.current} aria-current={!chaos ? "page" : undefined}>
            Services
          </Link>
          {chaosEnabled && (
            <Link to="/chaos" aria-current={chaos ? "page" : undefined}>
              Chaos Lab
            </Link>
          )}
          {grafana && <a href={grafana}>Grafana ↗</a>}
          <Link to="/catalog">Software catalog</Link>
        </nav>
        <div className="topbar-right">
          <span className={"live" + (error ? " stale" : "")} title="Data refreshes every 5 seconds">
            <i aria-hidden="true" />
            {error ? "Refresh failed" : updated ? `Live · ${ago(new Date(updated).toISOString(), now)}` : "Connecting…"}
          </span>
          <div className="seg theme" role="group" aria-label="Color theme">
            {(["system", "light", "dark"] as const).map((t) => (
              <button
                key={t}
                aria-pressed={theme === t}
                aria-label={t === "system" ? "System theme" : t === "light" ? "Light mode" : "Dark mode"}
                onClick={() => chooseTheme(t)}
              >
                {t === "system" ? "System" : t === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
          <div className="header-action">
            <button
              className="primary"
              {...lock("refresh")}
              onClick={() => action("refresh", "/refresh", {}, "Reassessment complete")}
            >
              {pending === "refresh" ? "Reassessing…" : "Reassess services"}
            </button>
            {note("refresh")}
          </div>
        </div>
      </div>
      {onService ? (
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to={"/reliability?" + listQuery.current}>Services</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{selected}</span>
        </nav>
      ) : (
        <header className="page-head">
          <h1>{chaos ? (chaosEnabled ? "Chaos Lab" : "Experiments") : "Reliability overview"}</h1>
          <p className="muted">
            {chaos
              ? "Controlled fault injection on the synthetic banking platform"
              : `Engineering maturity, measured availability and evidence coverage · ${windowsLabel} SLI window`}
          </p>
        </header>
      )}
      {onService && !s && <h1 className="sr">{selected}</h1>}
      {error && (
        <div className="banner error" role="alert">
          <b>Couldn't refresh.</b> {error}
          {updated ? ` Showing data from ${time(new Date(updated).toISOString())}.` : ""}{" "}
          <button
            className="link"
            {...lock("retry")}
            onClick={() => {
              if (pendingRef.current) return;
              pendingRef.current = "retry";
              setPending("retry");
              load().finally(() => {
                pendingRef.current = null;
                setPending(null);
              });
            }}
          >
            {pending === "retry" ? "Retrying…" : "Retry"}
          </button>
        </div>
      )}
      {body}
    </main>
  );
}
