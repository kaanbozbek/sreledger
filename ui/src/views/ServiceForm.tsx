import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, FlaskConical, LoaderCircle, Save, ShieldCheck, Wand2 } from 'lucide-react';
import { api } from '@/api';
import type { ConfigIssue, Draft, DraftTest, ManageInfo } from '@/types';
import { percent } from '@/format';
import { ErrorBanner, LoadingState, MaturityPill, PageHeader, SearchField, StatusPill } from '@/components';

const NEW_TEAM = '__new__';

function emptyDraft(info: ManageInfo): Draft {
  const profile = info.profiles.find((p) => p.id === 'service-basics')?.id ?? info.profiles[0]?.id ?? '';
  return {
    name: '', description: '', owner: info.teams[0]?.name ?? '', newTeam: info.teams.length === 0, system: '', lifecycle: 'production', dependsOn: [],
    criticality: 'tier-2', profile, endpoints: { health: '', ready: '', metrics: '', openapi: '' },
    prometheus: { selector: '', requests: '', errors: '', latencyP95: '' }, sloAvailability: 99.5, sloWindow: '5m',
    timeoutMs: null, rtoSeconds: null, rpo: '', runbookUrl: '', runbookText: '', dashboard: '', approveHosts: [],
  };
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }): JSX.Element {
  return <section className="surface p-5 sm:p-6"><p className="text-base font-bold text-slate-950">{title}</p><p className="mt-1 text-sm text-slate-500">{description}</p><div className="mt-5 grid gap-4 sm:grid-cols-2">{children}</div></section>;
}

function Field({ label, hint, issue, wide, htmlFor, children }: { label: string; hint?: string; issue?: string; wide?: boolean; htmlFor?: string; children: ReactNode }): JSX.Element {
  return <div className={wide ? 'sm:col-span-2' : ''}><label className="field-label" htmlFor={htmlFor}>{label}</label>{children}{issue ? <p className="mt-1.5 text-xs text-rose-700">{issue}</p> : hint ? <p className="mt-1.5 text-xs text-slate-400">{hint}</p> : null}</div>;
}

export function ServiceForm({ info, editName, onSaved, onCancel }: { info: ManageInfo; editName: string | null; onSaved: (name: string, created: boolean) => void; onCancel: () => void }): JSX.Element {
  const [draft, setDraft] = useState<Draft | null>(editName ? null : emptyDraft(info));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [test, setTest] = useState<DraftTest | null>(null);
  const [stale, setStale] = useState(false);
  const [issues, setIssues] = useState<ConfigIssue[]>([]);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [depQuery, setDepQuery] = useState('');
  const [runbookMode, setRunbookMode] = useState<'text' | 'url'>('text');
  const [metric, setMetric] = useState({ counter: '', status: 'code', histogram: '' });

  useEffect(() => {
    if (!editName) return;
    api.getDraft(editName)
      .then((d) => { setDraft({ ...d, approveHosts: [] }); setRunbookMode(d.runbookUrl && !d.runbookText ? 'url' : 'text'); })
      .catch((e: Error) => setLoadError(e.message));
  }, [editName]);

  const targets = useMemo(() => [
    ...info.components.filter((c) => c.name !== draft?.name).map((c) => ({ ref: `component:${c.name}`, label: c.name, kind: 'Component' })),
    ...info.resources.map((r) => ({ ref: `resource:${r.name}`, label: r.name, kind: 'Resource' })),
  ], [info, draft?.name]);

  if (loadError) return <div><a href="#/catalog" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={14} /> Catalog</a><ErrorBanner message={loadError} /></div>;
  if (!draft) return <LoadingState label="Loading service files" />;

  const create = !editName;
  const external = !!draft.identityExternal;
  const switching = !!editName && !!info.convertible?.includes(editName);
  const set = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); if (test) setStale(true); };
  const setEndpoint = (k: keyof Draft['endpoints'], v: string) => set({ endpoints: { ...draft.endpoints, [k]: v } });
  const setProm = (k: keyof Draft['prometheus'], v: string) => set({ prometheus: { ...draft.prometheus, [k]: v } });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const issue = (...fields: string[]) => issues.find((i) => fields.some((f) => i.field === f || i.field.startsWith(`${f}.`) || i.field.startsWith(`${f}[`)))?.message;
  const payload = (): Draft => ({ ...draft, runbookText: runbookMode === 'text' ? draft.runbookText : '', runbookUrl: runbookMode === 'url' ? draft.runbookUrl : '' });

  function fillQueries() {
    const c = metric.counter.trim();
    const h = metric.histogram.trim().replace(/_bucket$/, '');
    set({ prometheus: {
      ...draft!.prometheus,
      requests: c ? `sum(rate(${c}{$selector}[$window]))` : draft!.prometheus.requests,
      errors: c ? `sum(rate(${c}{$selector,${metric.status.trim() || 'code'}=~"5.."}[$window]))` : draft!.prometheus.errors,
      latencyP95: h ? `histogram_quantile(0.95, sum by (le) (rate(${h}_bucket{$selector}[$window])))` : draft!.prometheus.latencyP95,
    } });
  }

  async function runTest(): Promise<DraftTest | null> {
    setBusy('test');
    setError(null);
    try {
      const t = await api.testDraft(payload());
      setTest(t);
      setStale(false);
      setIssues(t.issues);
      return t;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    const t = await runTest();
    if (!t || t.issues.length) return;
    setBusy('save');
    try {
      const r = await api.saveDraft(payload(), create);
      if (!r.saved) { setIssues(r.issues); return; }
      onSaved(draft!.name, create);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const toggleHost = (rule: string) => set({ approveHosts: draft.approveHosts.includes(rule) ? draft.approveHosts.filter((r) => r !== rule) : [...draft.approveHosts, rule] });
  const toggleDep = (ref: string) => set({ dependsOn: draft.dependsOn.includes(ref) ? draft.dependsOn.filter((r) => r !== ref) : [...draft.dependsOn, ref] });
  const depList = [...targets, ...draft.dependsOn.filter((d) => !targets.some((t) => t.ref === d)).map((d) => ({ ref: d, label: d, kind: 'Not in catalog' }))]
    .filter((t) => t.label.toLowerCase().includes(depQuery.toLowerCase()));
  const result = test?.result;

  return <div className="animate-fade-up">
    <a href="#/catalog" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={14} /> Catalog</a>
    <PageHeader
      eyebrow="Service inventory"
      title={create ? 'Add service' : switching ? `Measure ${editName} with Prometheus` : `Edit ${editName}`}
      description={external
        ? 'Sets what the collector measures for this lab service. Identity stays in the packaged catalog. Only read-only probes are made; nothing is injected into the service.'
        : 'Registers the service in the catalog and tells the collector what to measure. Only read-only probes are made; nothing is injected into the service.'}
      actions={<>
        <button className="secondary-button" onClick={onCancel}>Cancel</button>
        <button className="secondary-button" onClick={() => void runTest()} disabled={!!busy || !draft.name}>{busy === 'test' ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />} Test connection</button>
        <button className="primary-button" onClick={() => void save()} disabled={!!busy || !draft.name || (!draft.owner && !external) || !draft.profile}>{busy === 'save' ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />} {create ? 'Add service' : switching ? 'Switch to Prometheus' : 'Save changes'}</button>
      </>}
    />
    {error && <ErrorBanner message={error} />}
    {external && <div role="note" className="mb-5 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
      <div>{switching
        ? <><strong>{draft.name}</strong> is scored from the lab's own evidence today. Saving switches it to Prometheus measurement with the values below, which were filled in from that evidence. Its chaos experiment checks (retry, circuit breaker, latency and outage experiments) no longer count, and the runbook must be added again below. </>
        : <><strong>{draft.name}</strong> is a lab service measured with Prometheus. </>}
        Owner, system and dependencies stay in the packaged catalog and cannot be changed here. To go back, use <em>Restore lab evidence</em> in the catalog.</div>
    </div>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        <Section title="Identity and ownership" description={external ? 'Read from the packaged catalog; not changed by this form.' : 'Written to catalog-info.yaml, the file Backstage reads.'}>
          <Field label="Service name" htmlFor="sf-name" hint={create ? 'Lowercase letters, digits and dashes. It cannot be changed later.' : 'The name cannot be changed.'} issue={issue('metadata.name')}>
            <input id="sf-name" className="control" value={draft.name} disabled={!create} autoComplete="off" spellCheck={false} placeholder="shipping-api" onChange={(e) => set({ name: e.target.value.toLowerCase() })} />
          </Field>
          <Field label="Owner team" htmlFor="sf-owner" issue={issue('spec.owner')} hint={draft.newTeam ? 'A Group entity is written to catalog/team-<name>.yaml.' : undefined}>
            <select id="sf-owner" className="control" disabled={external} value={draft.newTeam ? NEW_TEAM : draft.owner} onChange={(e) => (e.target.value === NEW_TEAM ? set({ newTeam: true, owner: '' }) : set({ newTeam: false, owner: e.target.value }))}>
              {info.teams.map((t) => <option key={t.name} value={t.name}>{t.title}</option>)}
              <option value={NEW_TEAM}>Create a new team…</option>
            </select>
            {draft.newTeam && <input aria-label="New team name" className="control mt-2" value={draft.owner} placeholder="logistics" autoComplete="off" spellCheck={false} onChange={(e) => set({ owner: e.target.value.toLowerCase() })} />}
          </Field>
          <Field label="Description" htmlFor="sf-desc" wide><input id="sf-desc" className="control" disabled={external} value={draft.description} placeholder="Quotes shipping prices for checkout" onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="System" htmlFor="sf-system" issue={issue('spec.system')}>
            <select id="sf-system" className="control" disabled={external} value={draft.system} onChange={(e) => set({ system: e.target.value })}><option value="">None</option>{info.systems.map((s) => <option key={s.name} value={s.name}>{s.title}</option>)}{draft.system && !info.systems.some((s) => s.name === draft.system) && <option value={draft.system}>{draft.system}</option>}</select>
          </Field>
          <Field label="Lifecycle" htmlFor="sf-life"><select id="sf-life" className="control" disabled={external} value={draft.lifecycle} onChange={(e) => set({ lifecycle: e.target.value as Draft['lifecycle'] })}><option value="production">Production</option><option value="experimental">Experimental</option><option value="deprecated">Deprecated</option></select></Field>
          <Field label="Criticality" htmlFor="sf-crit" issue={issue('spec.criticality')}><select id="sf-crit" className="control" value={draft.criticality} onChange={(e) => set({ criticality: e.target.value })}><option value="">Not set</option><option value="tier-1">Tier 1 · customer facing, critical</option><option value="tier-2">Tier 2 · important</option><option value="tier-3">Tier 3 · internal</option></select></Field>
          <Field label="Scoring profile" htmlFor="sf-profile" issue={issue('spec.profile')} hint={info.profiles.find((p) => p.id === draft.profile)?.description}><select id="sf-profile" className="control" value={draft.profile} onChange={(e) => set({ profile: e.target.value })}>{info.profiles.map((p) => <option key={p.id} value={p.id}>{p.id} {p.version}</option>)}</select></Field>
        </Section>

        {!external && <fieldset>
        <section className="surface p-5 sm:p-6">
          <p className="text-base font-bold text-slate-950">Dependencies <span className="font-normal text-slate-400">({draft.dependsOn.length})</span></p>
          <p className="mt-1 text-sm text-slate-500">What this service calls. Shown in the Catalog Graph and used for dependency checks.</p>
          {issue('spec.dependsOn') && <p className="mt-2 text-xs text-rose-700">{issue('spec.dependsOn')}</p>}
          <div className="mt-4 max-w-sm"><SearchField value={depQuery} onChange={setDepQuery} placeholder="Search components and resources..." /></div>
          <div className="mt-3 grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{depList.map((t) => <label key={t.ref} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${draft.dependsOn.includes(t.ref) ? 'border-teal-300 bg-teal-50/60 text-teal-900' : 'border-slate-200 text-slate-700 hover:border-slate-300'}`}><input type="checkbox" className="h-4 w-4 accent-teal-700" checked={draft.dependsOn.includes(t.ref)} onChange={() => toggleDep(t.ref)} /><span className="min-w-0 flex-1 truncate">{t.label}</span><span className="text-[10px] text-slate-400">{t.kind}</span></label>)}</div>
          {depList.length === 0 && <p className="mt-3 text-xs text-slate-400">{targets.length ? 'No match.' : 'The catalog has no other components or resources yet.'}</p>}
        </section>
        </fieldset>}

        <Section title="Endpoints" description="URLs the collector probes with read-only GET requests. Each host must be allowed by the network policy.">
          <Field label="Health" htmlFor="sf-health" issue={issue('spec.endpoints.health')}><input id="sf-health" className="control font-mono text-xs" value={draft.endpoints.health} placeholder="http://shipping-api:8080/healthz" spellCheck={false} onChange={(e) => setEndpoint('health', e.target.value)} /></Field>
          <Field label="Readiness" htmlFor="sf-ready" issue={issue('spec.endpoints.ready')}><input id="sf-ready" className="control font-mono text-xs" value={draft.endpoints.ready} placeholder="http://shipping-api:8080/readyz" spellCheck={false} onChange={(e) => setEndpoint('ready', e.target.value)} /></Field>
          <Field label="Metrics" htmlFor="sf-metrics" issue={issue('spec.endpoints.metrics')}><input id="sf-metrics" className="control font-mono text-xs" value={draft.endpoints.metrics} placeholder="http://shipping-api:8080/metrics" spellCheck={false} onChange={(e) => setEndpoint('metrics', e.target.value)} /></Field>
          <Field label="OpenAPI document" htmlFor="sf-openapi" issue={issue('spec.endpoints.openapi')}><input id="sf-openapi" className="control font-mono text-xs" value={draft.endpoints.openapi} placeholder="http://shipping-api:8080/openapi.json" spellCheck={false} onChange={(e) => setEndpoint('openapi', e.target.value)} /></Field>
        </Section>

        <Section title="Availability objective and telemetry" description={info.prometheus ? 'Queries run against the Prometheus configured for this environment. $selector and $window are filled in by the collector.' : 'Prometheus is not configured in platform.yaml, so these queries are saved but produce no evidence yet.'}>
          <Field label="Availability target (%)" htmlFor="sf-slo" issue={issue('spec.slo')}><input id="sf-slo" type="number" step="0.01" min="0" max="100" className="control" value={draft.sloAvailability ?? ''} placeholder="99.5" onChange={(e) => set({ sloAvailability: num(e.target.value) })} /></Field>
          <Field label="Window" htmlFor="sf-window" hint="Prometheus duration, for example 5m or 1h."><input id="sf-window" className="control" value={draft.sloWindow} onChange={(e) => set({ sloWindow: e.target.value })} /></Field>
          <Field label="Series selector" htmlFor="sf-selector" wide issue={issue('spec.prometheus.selector')} hint='Label matchers that identify this service, for example job="shipping-api".'><input id="sf-selector" className="control font-mono text-xs" value={draft.prometheus.selector} placeholder='job="shipping-api"' spellCheck={false} onChange={(e) => setProm('selector', e.target.value)} /></Field>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-600"><Wand2 size={14} className="text-teal-700" /> Build queries from metric names</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)_auto] sm:items-end">
              <div><label className="field-label" htmlFor="sf-counter">Request counter</label><input id="sf-counter" className="control font-mono text-xs" value={metric.counter} placeholder="http_requests_total" spellCheck={false} onChange={(e) => setMetric({ ...metric, counter: e.target.value })} /></div>
              <div><label className="field-label" htmlFor="sf-status">Status label</label><input id="sf-status" className="control font-mono text-xs" value={metric.status} spellCheck={false} onChange={(e) => setMetric({ ...metric, status: e.target.value })} /></div>
              <div><label className="field-label" htmlFor="sf-hist">Latency histogram</label><input id="sf-hist" className="control font-mono text-xs" value={metric.histogram} placeholder="http_request_duration_seconds" spellCheck={false} onChange={(e) => setMetric({ ...metric, histogram: e.target.value })} /></div>
              <button className="secondary-button" disabled={!metric.counter.trim() && !metric.histogram.trim()} onClick={fillQueries}>Fill queries</button>
            </div>
          </div>
          <Field label="Requests per second" htmlFor="sf-req" wide issue={issue('spec.prometheus.requests')}><input id="sf-req" className="control font-mono text-xs" value={draft.prometheus.requests} spellCheck={false} onChange={(e) => setProm('requests', e.target.value)} /></Field>
          <Field label="Errors per second" htmlFor="sf-err" wide issue={issue('spec.prometheus.errors')}><input id="sf-err" className="control font-mono text-xs" value={draft.prometheus.errors} spellCheck={false} onChange={(e) => setProm('errors', e.target.value)} /></Field>
          <Field label="p95 latency (seconds)" htmlFor="sf-lat" wide issue={issue('spec.prometheus.latencyP95')}><input id="sf-lat" className="control font-mono text-xs" value={draft.prometheus.latencyP95} spellCheck={false} onChange={(e) => setProm('latencyP95', e.target.value)} /></Field>
        </Section>

        <Section title="Operations" description="Recovery targets and documentation used by the operational readiness checks.">
          <Field label="Client timeout (ms)" htmlFor="sf-timeout" issue={issue('spec.resilience')}><input id="sf-timeout" type="number" min="1" className="control" value={draft.timeoutMs ?? ''} placeholder="2000" onChange={(e) => set({ timeoutMs: num(e.target.value) })} /></Field>
          <Field label="Recovery time objective (s)" htmlFor="sf-rto" issue={issue('spec.recovery.rtoSeconds')}><input id="sf-rto" type="number" min="1" className="control" value={draft.rtoSeconds ?? ''} placeholder="300" onChange={(e) => set({ rtoSeconds: num(e.target.value) })} /></Field>
          <Field label="Recovery point objective" htmlFor="sf-rpo" wide issue={issue('spec.recovery.rpo')}><input id="sf-rpo" className="control" value={draft.rpo} placeholder="N/A: nothing is stored" onChange={(e) => set({ rpo: e.target.value })} /></Field>
          <Field label="Dashboard link" htmlFor="sf-dash" wide issue={issue('spec.dashboard')} hint="Optional. Shown on the service page; never probed."><input id="sf-dash" className="control font-mono text-xs" value={draft.dashboard} placeholder="https://grafana.example.com/d/shipping" spellCheck={false} onChange={(e) => set({ dashboard: e.target.value })} /></Field>
          <div className="sm:col-span-2">
            <div className="mb-2 flex items-center justify-between"><p className="field-label mb-0">Runbook</p><div className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">{(['text', 'url'] as const).map((m) => <button key={m} aria-pressed={runbookMode === m} className={`h-6 rounded-md px-3 text-xs font-semibold transition ${runbookMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`} onClick={() => setRunbookMode(m)}>{m === 'text' ? 'Write here' : 'Link'}</button>)}</div></div>
            {runbookMode === 'text'
              ? <textarea aria-label="Runbook text" className="min-h-[140px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 shadow-sm transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:ring-2 focus:ring-teal-100" value={draft.runbookText} placeholder={'# shipping-api runbook\n\n## Symptoms\n## Diagnosis\n## Mitigation'} onChange={(e) => set({ runbookText: e.target.value })} />
              : <input aria-label="Runbook URL" className="control font-mono text-xs" value={draft.runbookUrl} placeholder="https://wiki.example.com/runbooks/shipping-api" spellCheck={false} onChange={(e) => set({ runbookUrl: e.target.value })} />}
            {issue('spec.runbook') ? <p className="mt-1.5 text-xs text-rose-700">{issue('spec.runbook')}</p> : <p className="mt-1.5 text-xs text-slate-400">{runbookMode === 'text' ? 'Saved as RUNBOOK.md next to the service files.' : 'The link is probed like an endpoint, so its host must be allowed.'}</p>}
          </div>
        </Section>
      </div>

      <div className="space-y-5 xl:sticky xl:top-24 xl:h-fit">
        <div className="surface p-5">
          <div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Connection test</p>{test && !stale && (test.issues.length ? <AlertTriangle size={18} className="text-amber-600" /> : <CheckCircle2 size={18} className="text-emerald-600" />)}</div>
          {!test ? <p className="mt-3 text-xs leading-5 text-slate-500">Validates the files and runs one real, read-only assessment without saving anything. Saving runs it again.</p> : <>
            {stale && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">The form changed since this test.</p>}
            {test.hosts.length > 0 && <div className="mt-4"><p className="text-xs font-semibold text-slate-600">Network destinations</p><ul className="mt-2 space-y-2">{test.hosts.map((h) => <li key={h.rule} className={`rounded-lg border p-3 text-xs ${h.status === 'blocked' ? 'border-rose-200 bg-rose-50/60' : 'border-amber-200 bg-amber-50/40'}`}>
              {h.status === 'blocked'
                ? <p className="font-semibold text-rose-800">{h.rule} cannot be allowed</p>
                : <label className="flex items-start gap-2 font-semibold text-amber-900"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-teal-700" checked={draft.approveHosts.includes(h.rule)} onChange={() => toggleHost(h.rule)} />Allow the collector to call {h.rule}</label>}
              <p className="mt-1 leading-5 text-slate-500">{h.reason} · {h.field}</p>
            </li>)}</ul><p className="mt-2 text-[11px] leading-4 text-slate-400">Approved destinations are added to network.managed.yaml. Cloud metadata and link-local addresses are always refused.</p></div>}
            {issues.length > 0 && <div className="mt-4"><p className="text-xs font-semibold text-slate-600">{issues.length} {issues.length === 1 ? 'issue' : 'issues'} to fix</p><ul className="mt-2 space-y-1.5">{issues.map((i, n) => <li key={n} className="text-xs leading-5 text-rose-700"><span className="font-mono text-slate-500">{i.field}</span> {i.message}</li>)}</ul></div>}
            {issues.length === 0 && !result && <p className="mt-3 text-xs text-slate-500">No issues.</p>}
            {result && <div className="mt-4 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-600">Preview assessment</p>{result.maturity && <MaturityPill maturity={result.maturity} />}</div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold tabular-nums text-slate-900">{result.score?.toFixed(1) ?? '—'}</p><p className="text-[10px] text-slate-500">Score</p></div>
                <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold tabular-nums text-slate-900">{result.coverage ?? '—'}%</p><p className="text-[10px] text-slate-500">Evidence</p></div>
                <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold tabular-nums text-slate-900">{result.availability === null || result.availability === undefined ? '—' : percent(result.availability, 1)}</p><p className="text-[10px] text-slate-500">Availability</p></div>
              </div>
              <ul className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">{(result.checks ?? []).map((c) => <li key={c.id} className="flex items-start justify-between gap-2 py-2"><span className="min-w-0"><span className="block text-xs font-semibold text-slate-700">{c.name}</span><span className="block truncate text-[11px] text-slate-400" title={c.reason ?? c.evidence ?? ''}>{(c.status === 'PASS' ? c.evidence : c.reason ?? c.evidence) ?? ''}</span></span><StatusPill status={c.status} /></li>)}</ul>
            </div>}
          </>}
        </div>
        <div className="surface p-5">
          <div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Files written</p><FileText size={17} className="text-slate-400" /></div>
          <ul className="mt-4 space-y-2 font-mono text-[11px] text-slate-600">
            {!external && <li>services/{draft.name || '<name>'}/catalog-info.yaml</li>}
            <li>services/{draft.name || '<name>'}/reliability.yaml</li>
            {switching && <li>services/{draft.name}/lab-origin.yaml</li>}
            {switching && <li>services.yaml (this service's entry moves out)</li>}
            {runbookMode === 'text' && draft.runbookText.trim() && <li>services/{draft.name || '<name>'}/RUNBOOK.md</li>}
            {draft.newTeam && <li>catalog/team-{draft.owner || '<team>'}.yaml</li>}
            {draft.approveHosts.length > 0 && <li>network.managed.yaml</li>}
          </ul>
          <p className="mt-3 text-xs leading-5 text-slate-500">Plain files in the environment folder: review them, keep them in git, or edit them by hand later.</p>
        </div>
        <div className="surface p-5"><div className="flex items-center gap-2 text-sm font-bold text-slate-900"><ShieldCheck size={17} className="text-emerald-600" /> Read-only by design</div><p className="mt-3 text-xs leading-5 text-slate-500">Registering a service grants no fault injection, load or restart rights. The collector only sends GET requests to approved destinations and stores no credentials.</p></div>
      </div>
    </div>
  </div>;
}
