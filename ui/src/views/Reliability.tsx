import { useState } from 'react';
import { Activity, AlertTriangle, BarChart3, CheckCircle2, Filter, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Maturity } from '@/types';
import { exact, percent, relative } from '@/format';
import { EmptyState, MaturityPill, PageHeader, SearchField, StatCard } from '@/components';
import { maturityDot, serviceHref, sloMet, type Workspace } from '@/workspace';

const ORDER: Maturity[] = ['Critical', 'Bronze', 'Silver', 'Gold'];

export function ReliabilityView({ data, onReassess, reassessing }: { data: Workspace; onReassess: () => void; reassessing: boolean }): JSX.Element {
  const [query, setQuery] = useState('');
  const [maturity, setMaturity] = useState<Maturity | 'All'>('All');
  const services = data.services;
  const filtered = services
    .filter((s) => `${s.name} ${s.owner ?? ''}`.toLowerCase().includes(query.toLowerCase()) && (maturity === 'All' || s.maturity === maturity))
    .sort((a, b) => ORDER.indexOf(a.maturity) - ORDER.indexOf(b.maturity) || a.score - b.score);
  const mean = services.length ? services.reduce((sum, s) => sum + s.score, 0) / services.length : null;
  const withSlo = services.filter((s) => sloMet(s) !== null);
  const met = withSlo.filter((s) => sloMet(s)).length;
  const coverage = services.length ? Math.round(services.reduce((sum, s) => sum + s.coverage, 0) / services.length) : null;
  const gates = services.reduce((sum, s) => sum + s.gateFailures.length, 0);
  const counts = ORDER.map((m) => ({ maturity: m, count: services.filter((s) => s.maturity === m).length }));
  const total = Math.max(services.length, 1);
  const latest = services.map((s) => s.timestamp).sort().pop() ?? null;

  return <div className="animate-fade-up">
    <PageHeader eyebrow="Operational posture" title="Reliability overview" description="A decision-ready view of service maturity, availability objectives, and evidence coverage." actions={<button className="primary-button" onClick={onReassess} disabled={reassessing}><RefreshCw size={16} className={reassessing ? 'animate-spin' : ''} /> {reassessing ? 'Reassessing' : 'Reassess services'}</button>} />
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="surface p-5 sm:col-span-2">
        <div className="flex items-center justify-between"><div><p className="text-xs font-semibold text-slate-500">Maturity distribution</p><p className="mt-1 text-xs text-slate-400">{services.length} services in view · assessed <span title={exact(latest)}>{relative(latest)}</span></p></div><BarChart3 size={18} className="text-slate-400" /></div>
        <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100">{counts.map(({ maturity: m, count }) => <div key={m} className={maturityDot[m]} style={{ width: `${(count / total) * 100}%` }} title={`${m}: ${count}`} />)}</div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">{counts.map(({ maturity: m, count }) => <div key={m} className="flex items-center gap-2 text-xs text-slate-600"><span className={`h-2 w-2 rounded-sm ${maturityDot[m]}`} />{m} <span className="font-semibold text-slate-400">{count}</span></div>)}</div>
      </div>
      <StatCard label="Mean maturity score" value={mean === null ? '—' : mean.toFixed(1)} detail="out of 100 points" tone="teal" icon={<Activity size={17} />} />
      <StatCard label="SLOs met" value={withSlo.length ? `${met} / ${withSlo.length}` : '—'} detail={withSlo.length === services.length ? 'Measured availability against target' : `${services.length - withSlo.length} services without a measured objective`} icon={<ShieldCheck size={17} />} />
    </div>
    <div className="mb-5 grid gap-4 sm:grid-cols-2">
      <StatCard label="Evidence coverage" value={coverage === null ? '—' : `${coverage}%`} detail="Checks with fresh evidence, averaged across services" tone={coverage !== null && coverage >= 75 ? 'teal' : 'amber'} icon={<CheckCircle2 size={17} />} />
      <div className="surface flex items-center justify-between p-5"><div><p className="text-xs font-semibold text-slate-500">Open reliability work</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{gates}</p><p className="mt-3 text-xs text-slate-500">Failing maturity gates across services</p></div><div className={`rounded-lg p-2.5 ${gates ? 'bg-amber-50 text-amber-700' : 'bg-slate-50 text-slate-500'}`}><AlertTriangle size={17} /></div></div>
    </div>
    <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)]">
      <div className="surface h-fit p-5">
        <div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Filters</p><Filter size={16} className="text-slate-400" /></div>
        <div className="mt-5"><p className="field-label">Maturity</p><div className="space-y-2">{(['All', 'Gold', 'Silver', 'Bronze', 'Critical'] as const).map((item) => <button key={item} aria-pressed={maturity === item} onClick={() => setMaturity(item)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${maturity === item ? 'bg-teal-50 font-semibold text-teal-700' : 'text-slate-600 hover:bg-slate-50'}`}><span className="flex items-center gap-2">{item !== 'All' && <span className={`h-2 w-2 rounded-full ${maturityDot[item]}`} />}{item}</span><span className="text-xs text-slate-400">{item === 'All' ? services.length : services.filter((s) => s.maturity === item).length}</span></button>)}</div></div>
      </div>
      <div className="surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-base font-bold text-slate-950">Services <span className="font-normal text-slate-400">· {filtered.length}</span></h2><p className="mt-1 text-xs text-slate-500">Sorted by maturity and score, lowest first. Select a service for its evidence.</p></div><div className="w-full sm:w-72"><SearchField value={query} onChange={setQuery} placeholder="Search services or teams..." /></div></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left">
          <thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Maturity', 'Score', 'Availability', 'Open gates', 'Assessed'].map((h) => <th key={h} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{filtered.map((s) => <tr key={s.name} className="cursor-pointer transition hover:bg-slate-50/70" onClick={() => { window.location.hash = serviceHref(s.name); }}>
            <td className="px-5 py-4"><a className="text-sm font-bold text-slate-800 hover:text-teal-700" href={serviceHref(s.name)}>{s.name}</a><p className="mt-1 text-xs text-slate-400">{(s.owner ?? '—').split('/').pop()}{s.criticality ? ` · ${s.criticality}` : ''} · {s.profile.id}</p></td>
            <td className="px-5 py-4"><MaturityPill maturity={s.maturity} /></td>
            <td className="px-5 py-4"><div className="flex items-center gap-3"><span className="w-10 text-right text-sm font-bold tabular-nums text-slate-700">{s.score.toFixed(1)}</span><span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${maturityDot[s.maturity]}`} style={{ width: `${Math.min(s.score, 100)}%` }} /></span></div></td>
            <td className="px-5 py-4 text-sm tabular-nums text-slate-700">{s.availability !== null ? <>{percent(s.availability)}{s.target !== null && <span className={`ml-1 text-xs ${sloMet(s) ? 'text-slate-400' : 'text-rose-600'}`}>/ {percent(s.target)}</span>}</> : <span className="text-slate-400">No data</span>}</td>
            <td className="px-5 py-4"><span className={`text-sm font-semibold ${s.gateFailures.length ? 'text-amber-700' : 'text-slate-400'}`} title={s.gateFailures.join(', ')}>{s.gateFailures.length || '—'} {s.gateFailures.length > 0 && <span className="font-normal">open</span>}</span></td>
            <td className="px-5 py-4 text-xs text-slate-500" title={exact(s.timestamp)}>{relative(s.timestamp)}</td>
          </tr>)}</tbody>
        </table></div>
        {filtered.length === 0 && <EmptyState title={services.length ? 'No services match' : 'No assessments yet'} description={services.length ? 'Clear the maturity filter or search for another service.' : 'Add a service from the Catalog page. Its first assessment appears within a minute.'} />}
      </div>
    </div>
  </div>;
}
