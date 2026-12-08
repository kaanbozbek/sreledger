import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, ExternalLink, Lightbulb, SlidersHorizontal } from 'lucide-react';
import type { Check, Status } from '@/types';
import { exact, relative } from '@/format';
import { EmptyState, PageHeader, SearchField, StatCard, StatusPill, initials, statusStyles } from '@/components';
import { serviceHref, type Workspace } from '@/workspace';

const ALL: Status[] = ['PASS', 'FAIL', 'UNKNOWN', 'N/A'];

export function InsightsView({ data }: { data: Workspace }): JSX.Element {
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState('All');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [statuses, setStatuses] = useState<Set<Status>>(new Set(ALL));
  const rows = useMemo(() => data.services.flatMap((s) => s.checks.map((c) => ({ service: s.name, gate: s.gates.includes(c.id), check: c }))), [data.services]);
  const categories = [...new Set(rows.map((r) => r.check.category))].sort();
  const filtered = rows.filter(({ service, check }) => {
    const text = `${check.name} ${check.evidence ?? ''} ${check.reason ?? ''} ${service}`.toLowerCase();
    const matchesPreset = preset === 'All' || (preset === 'Needs attention' ? check.status === 'FAIL' || check.status === 'UNKNOWN' : check.category === preset);
    return text.includes(query.toLowerCase()) && matchesPreset && statuses.has(check.status);
  });
  const scored = rows.filter((r) => r.check.status !== 'N/A');
  const passing = scored.filter((r) => r.check.status === 'PASS').length;
  const attention = rows.filter((r) => r.check.status === 'FAIL' || r.check.status === 'UNKNOWN').length;
  const failing = rows.filter((r) => r.check.status === 'FAIL').length;

  const toggle = (s: Status) => setStatuses((cur) => { const next = new Set(cur); if (next.has(s)) next.delete(s); else next.add(s); return next; });
  const evidenceLine = (c: Check) => (c.status === 'PASS' ? c.evidence : c.reason ?? c.evidence) ?? 'No evidence recorded';

  return <div className="animate-fade-up">
    <PageHeader eyebrow="Engineering evidence" title="Tech Insights" description="Review the checks that prove services are observable, available, and ready to operate." actions={<button className="secondary-button" onClick={() => setAdvancedOpen((v) => !v)}><SlidersHorizontal size={16} /> {advancedOpen ? 'Hide advanced' : 'More filters'}</button>} />
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      <StatCard label="Checks in scope" value={String(rows.length)} detail={`Across ${data.services.length} assessed services`} tone="teal" icon={<Lightbulb size={17} />} />
      <StatCard label="Passing evidence" value={scored.length ? `${Math.round((passing / scored.length) * 100)}%` : '—'} detail={`${passing} of ${scored.length} applicable checks passing`} icon={<CheckCircle2 size={17} />} />
      <StatCard label="Needs attention" value={String(attention)} detail={`${failing} failing · ${attention - failing} without evidence`} tone={failing ? 'rose' : attention ? 'amber' : 'teal'} icon={<AlertTriangle size={17} />} />
    </div>
    <div className="surface overflow-hidden">
      <div className="border-b border-slate-200 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="text-base font-bold text-slate-950">Checks <span className="font-normal text-slate-400">({filtered.length} shown)</span></h2><p className="mt-1 text-xs text-slate-500">Start with a preset, then narrow down only when necessary.</p></div><div className="w-full lg:w-80"><SearchField value={query} onChange={setQuery} placeholder="Search checks or services..." /></div></div>
        <div className="mt-4 flex flex-wrap gap-2">{['All', 'Needs attention', ...categories].map((item) => <button key={item} aria-pressed={preset === item} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${preset === item ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`} onClick={() => setPreset(item)}>{item}</button>)}</div>
        {advancedOpen && <div className="mt-4 grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
          <div className="sm:col-span-2"><p className="field-label">Status</p><div className="flex flex-wrap gap-2">{ALL.map((s) => <button key={s} aria-pressed={statuses.has(s)} onClick={() => toggle(s)} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${statuses.has(s) ? 'border-teal-200 bg-white text-teal-700' : 'border-slate-200 bg-transparent text-slate-400'}`}><span className={`h-2 w-2 rounded-full ${statusStyles[s].dot}`} />{statusStyles[s].label}</button>)}</div></div>
          <div className="flex items-end"><button className="secondary-button w-full" onClick={() => { setPreset('All'); setStatuses(new Set(ALL)); setQuery(''); }}>Clear all filters</button></div>
        </div>}
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left">
        <thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Check', 'Evidence', 'Status', 'Last observed', ''].map((h) => <th key={h || 'open'} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{filtered.map(({ service, gate, check }) => <tr key={`${service}-${check.id}`} className="transition hover:bg-slate-50/70">
          <td className="px-5 py-4"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold text-slate-500">{initials(service)}</span><span className="text-sm font-semibold text-slate-800">{service}</span></div></td>
          <td className="px-5 py-4"><p className="text-sm font-semibold text-slate-700">{check.name}</p><p className="mt-1 text-xs text-slate-400">{check.category}{gate ? ' · maturity gate' : ''}</p></td>
          <td className="max-w-[420px] px-5 py-4"><p className="truncate text-sm text-slate-700" title={evidenceLine(check)}>{evidenceLine(check)}</p><p className="mt-1 truncate text-xs text-slate-400">{check.source ? `Source: ${check.source}` : check.description}</p></td>
          <td className="px-5 py-4"><StatusPill status={check.status} /></td>
          <td className="px-5 py-4 text-xs text-slate-500"><div className="flex items-center gap-1.5" title={exact(check.evaluated)}><Clock3 size={13} />{relative(check.evaluated)}</div></td>
          <td className="px-5 py-4 text-right"><a aria-label={`Open ${check.name} on ${service}`} className="inline-flex rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" href={`${serviceHref(service)}/${encodeURIComponent(check.id)}`}><ExternalLink size={16} /></a></td>
        </tr>)}</tbody>
      </table></div>
      {filtered.length === 0 && <EmptyState title={rows.length ? 'No checks match these filters' : 'No checks yet'} description={rows.length ? 'Try one of the quick presets or clear the advanced status filters.' : 'Checks appear after the first assessment of a configured service.'} />}
    </div>
  </div>;
}
