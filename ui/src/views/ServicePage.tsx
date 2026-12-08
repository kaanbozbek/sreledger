import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, CheckCircle2, ExternalLink, Gauge, Pencil, ShieldCheck } from 'lucide-react';
import type { Capability, ServiceAssessment, Status } from '@/types';
import { entityName, exact, percent, relative } from '@/format';
import { MaturityPill, PageHeader, StatCard, StatusPill, statusStyles } from '@/components';

const capability: Record<Capability['status'], { label: string; dot: string }> = {
  measured: { label: 'Measured', dot: 'bg-emerald-500' },
  partial: { label: 'Partly measured', dot: 'bg-amber-500' },
  unavailable: { label: 'Unavailable', dot: 'bg-rose-500' },
  'not-configured': { label: 'Not configured', dot: 'bg-amber-500' },
  'not-in-profile': { label: 'Not in profile', dot: 'bg-slate-300' },
};

export function ServicePage({ service, focusCheck, editable }: { service: ServiceAssessment; focusCheck: string | null; editable: boolean }): JSX.Element {
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [open, setOpen] = useState<string | null>(focusCheck);
  useEffect(() => {
    setOpen(focusCheck);
    if (focusCheck) window.setTimeout(() => document.getElementById(`check-${focusCheck}`)?.scrollIntoView({ block: 'center' }), 50);
  }, [focusCheck]);
  const counts = useMemo(() => Object.fromEntries((['PASS', 'FAIL', 'UNKNOWN', 'N/A'] as Status[]).map((s) => [s, service.checks.filter((c) => c.status === s).length])) as Record<Status, number>, [service]);
  const categories = [...new Set(service.checks.map((c) => c.category))];
  const met = service.availability !== null && service.target !== null ? service.availability >= service.target : null;
  const history = service.history.slice(-12);

  return <div className="animate-fade-up">
    <a href="#/reliability" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={14} /> Reliability overview</a>
    <PageHeader
      eyebrow={`Service assessment · ${service.profile.id} ${service.profile.version}`}
      title={service.name}
      description={`Owned by ${entityName(service.owner)}${service.criticality ? ` · ${service.criticality}` : ''}${service.dependency ? ` · depends on ${service.dependency}` : ''}. Assessed ${relative(service.timestamp)} (${exact(service.timestamp)}).`}
      actions={<>
        <MaturityPill maturity={service.maturity} />
        {service.links.dashboard && <a className="secondary-button" href={service.links.dashboard} target="_blank" rel="noreferrer">Dashboard <ExternalLink size={15} /></a>}
        {editable && <a className="secondary-button" href={`#/catalog/edit/${encodeURIComponent(service.name)}`}><Pencil size={15} /> Edit service</a>}
      </>}
    />
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Maturity score" value={service.score.toFixed(1)} detail={`Gold ≥ ${service.profile.bands.gold} · Silver ≥ ${service.profile.bands.silver} · Bronze ≥ ${service.profile.bands.bronze}`} tone="teal" icon={<Activity size={17} />} />
      <StatCard label={`Availability (${service.window})`} value={percent(service.availability)} detail={service.availability === null ? 'Not measured: no fresh Prometheus data' : service.target !== null ? `Target ${percent(service.target)}${service.budget !== null ? ` · ${Math.round(service.budget * 100)}% of budget used` : ''}` : 'No objective declared'} tone={met === false ? 'rose' : 'slate'} icon={<ShieldCheck size={17} />} />
      <StatCard label="Evidence coverage" value={`${service.coverage}%`} detail={`${counts.UNKNOWN} checks without fresh evidence`} tone={service.coverage >= 75 ? 'teal' : 'amber'} icon={<CheckCircle2 size={17} />} />
      <div className="surface p-5"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-slate-500">Score history</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{service.history.length}</p></div><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-50 text-slate-600"><Gauge size={17} /></span></div>
        {history.length > 1 ? <div className="mt-3 flex h-6 items-end gap-0.5" aria-label="Recent scores">{history.map((h, i) => <span key={i} title={`${Number(h.score).toFixed(1)} · ${exact(h.at)}`} className="flex-1 rounded-sm bg-teal-200" style={{ height: `${Math.max(8, Number(h.score))}%` }} />)}</div> : <p className="mt-3 text-xs text-slate-500">Stored assessments</p>}
      </div>
    </div>
    {service.gateFailures.length > 0 && <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/60 px-5 py-4 text-sm text-amber-900"><strong>Open maturity gates:</strong> {service.gateFailures.join(', ')}. A failing gate caps the band regardless of the score. Gates in this profile: {service.gates.join(', ') || 'none'}.</div>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-base font-bold text-slate-950">Checks <span className="font-normal text-slate-400">({service.checks.length})</span></h2><p className="mt-1 text-xs text-slate-500">Select a check for its evidence, source, reason and remediation.</p></div>
          <div className="flex flex-wrap gap-2">{(['all', 'FAIL', 'UNKNOWN', 'PASS', 'N/A'] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${filter === f ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>{f === 'all' ? 'All' : statusStyles[f].label} <span className="opacity-70">{f === 'all' ? service.checks.length : counts[f]}</span></button>)}</div>
        </div>
        {categories.map((cat) => {
          const items = service.checks.filter((c) => c.category === cat && (filter === 'all' || c.status === filter));
          if (!items.length) return null;
          return <div key={cat}>
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-2"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{cat}</span><span className="text-xs tabular-nums text-slate-400">{service.categories[cat] ?? '—'}%</span></div>
            <ul className="divide-y divide-slate-100">{items.map((c) => <li key={c.id} id={`check-${c.id}`}>
              <button className={`grid w-full grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-left transition hover:bg-slate-50/70 ${open === c.id ? 'bg-slate-50' : ''}`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                <StatusPill status={c.status} />
                <span className="min-w-0"><span className="text-sm font-semibold text-slate-800">{c.name}</span>{service.gates.includes(c.id) && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">gate</span>}<span className="mt-0.5 block truncate text-xs text-slate-500">{(c.status === 'PASS' ? c.evidence : c.reason ?? c.evidence) ?? 'No evidence recorded'}</span></span>
                <span className="text-xs tabular-nums text-slate-400">weight {c.weight}</span>
              </button>
              {open === c.id && <dl className="grid gap-x-6 gap-y-2 border-t border-slate-100 bg-slate-50 px-5 py-4 text-xs sm:grid-cols-[120px_minmax(0,1fr)]">
                <dt className="font-semibold text-slate-500">Checks that</dt><dd className="text-slate-800">{c.description}</dd>
                <dt className="font-semibold text-slate-500">Evidence</dt><dd className="break-words font-mono text-slate-800">{c.evidence ?? '—'}</dd>
                <dt className="font-semibold text-slate-500">Source</dt><dd className="break-words text-slate-800">{c.source ?? '—'}</dd>
                <dt className="font-semibold text-slate-500">Evaluated</dt><dd className="text-slate-800">{exact(c.evaluated) || '—'}</dd>
                {c.reason && <><dt className="font-semibold text-slate-500">Reason</dt><dd className="text-slate-800">{c.reason}</dd></>}
                {c.status !== 'PASS' && c.status !== 'N/A' && <><dt className="font-semibold text-slate-500">How to fix</dt><dd className="text-slate-800">{c.remediation}</dd></>}
              </dl>}
            </li>)}</ul>
          </div>;
        })}
      </div>
      <div className="space-y-5">
        {service.capabilities && <div className="surface p-5">
          <p className="text-sm font-bold text-slate-900">What is measured</p>
          <p className="mt-1 text-xs text-slate-500">Each source feeding this assessment.</p>
          <ul className="mt-4 space-y-3">{service.capabilities.map((cap) => <li key={cap.id} className="text-xs">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-700">{cap.label}</span><span className="flex items-center gap-1.5 text-slate-500"><span className={`h-1.5 w-1.5 rounded-full ${capability[cap.status].dot}`} />{capability[cap.status].label}</span></div>
            {cap.reason && <p className="mt-1 leading-5 text-slate-500">{cap.reason}</p>}
          </li>)}</ul>
        </div>}
        <div className="surface p-5">
          <p className="text-sm font-bold text-slate-900">Scoring profile</p>
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex justify-between gap-4"><span className="text-slate-500">Profile</span><span className="font-semibold text-slate-700">{service.profile.id} {service.profile.version}</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-500">Evidence max age</span><span className="font-semibold text-slate-700">{Math.round(service.profile.maxAgeSeconds / 60)} min</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-500">Gates</span><span className="text-right font-semibold text-slate-700">{service.gates.join(', ') || 'none'}</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-500">SLO window</span><span className="font-semibold text-slate-700">{service.window}</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
