import { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AlertTriangle, Database, ExternalLink, FilePlus2, Pencil, Plus, RotateCcw, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ServiceAssessment } from '@/types';
import { entityName, percent } from '@/format';
import { EmptyState, MaturityPill, PageHeader, SearchField, StatCard, initials } from '@/components';
import { go, serviceHref, sloMet, type Workspace } from '@/workspace';

interface Row {
  name: string;
  description: string;
  owner: string;
  type: string;
  lifecycle: string;
  system: string;
  assessment: ServiceAssessment | undefined;
  inCatalog: boolean;
}

export function CatalogView({ data, onDelete }: { data: Workspace; onDelete: (name: string) => void }): JSX.Element {
  const [query, setQuery] = useState('');
  const [lifecycle, setLifecycle] = useState('all');
  const [owner, setOwner] = useState('all');
  const [assessed, setAssessed] = useState('all');
  const [showFilters, setShowFilters] = useState(false);

  const rows = useMemo<Row[]>(() => {
    const byName = new Map(data.services.map((s) => [s.name, s]));
    const out: Row[] = data.entities
      .filter((e) => e.kind === 'Component')
      .map((e) => ({
        name: e.metadata.name,
        description: e.metadata.description ?? '',
        owner: entityName(e.spec?.owner),
        type: e.spec?.type ?? 'component',
        lifecycle: e.spec?.lifecycle ?? '—',
        system: entityName(e.spec?.system),
        assessment: byName.get(e.metadata.name),
        inCatalog: true,
      }));
    for (const s of data.services) {
      if (!out.some((r) => r.name === s.name)) {
        out.push({ name: s.name, description: '', owner: entityName(s.owner), type: 'service', lifecycle: '—', system: '—', assessment: s, inCatalog: false });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [data.entities, data.services]);

  const owners = [...new Set(rows.map((r) => r.owner))].sort();
  const lifecycles = [...new Set(rows.map((r) => r.lifecycle))].sort();
  const filtered = rows.filter((r) => {
    const text = `${r.name} ${r.owner} ${r.description} ${r.system}`.toLowerCase();
    return text.includes(query.toLowerCase())
      && (lifecycle === 'all' || r.lifecycle === lifecycle)
      && (owner === 'all' || r.owner === owner)
      && (assessed === 'all' || (assessed === 'yes' ? !!r.assessment : !r.assessment));
  });
  const activeFilters = Number(lifecycle !== 'all') + Number(owner !== 'all') + Number(assessed !== 'all');
  const attention = rows.filter((r) => r.assessment && (r.assessment.maturity === 'Critical' || sloMet(r.assessment) === false)).length;
  const notAssessed = rows.filter((r) => !r.assessment).length;
  const manage = data.manage;
  const editable = new Set(manage?.editable ?? []);
  const convertible = new Set(manage?.convertible ?? []);
  const converted = new Set(manage?.converted ?? []);
  const canAdd = !!manage?.enabled;

  return <div className="animate-fade-up">
    <PageHeader
      eyebrow="Service inventory"
      title="Catalog"
      description="Every component in the software catalog, its owner, and the reliability assessment it receives."
      actions={<>
        <button className="secondary-button" onClick={() => setShowFilters((v) => !v)}><SlidersHorizontal size={16} /> {showFilters ? 'Hide filters' : 'Filters'}{activeFilters > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-100 px-1 text-[10px] text-teal-700">{activeFilters}</span>}</button>
        <button className="primary-button" disabled={!canAdd} title={canAdd ? 'Register a service with the catalog and the collector' : manage?.reason ?? 'Loading'} onClick={() => go('#/catalog/new')}><Plus size={16} /> Add service</button>
      </>}
    />
    {manage && !manage.enabled && <p className="-mt-3 mb-5 text-xs text-slate-500">Adding services from the portal is off: {manage.reason}. Services can still be added as files; see docs/FIRST_SERVICE.md.</p>}
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Services in catalog" value={String(rows.length)} detail={`Owned by ${owners.filter((o) => o !== '—').length} ${owners.length === 1 ? 'team' : 'teams'}`} tone="teal" icon={<Database size={17} />} />
      <StatCard label="Production services" value={String(rows.filter((r) => r.lifecycle === 'production').length)} detail="Lifecycle declared in catalog-info.yaml" icon={<ShieldCheck size={17} />} />
      <StatCard label="Needs attention" value={String(attention)} detail="Critical maturity or availability below target" tone={attention ? 'rose' : 'slate'} icon={<AlertTriangle size={17} />} />
      <StatCard label="Not assessed" value={String(notAssessed)} detail="In the catalog without reliability.yaml" tone={notAssessed ? 'amber' : 'slate'} icon={<FilePlus2 size={17} />} />
    </div>
    <div className="surface overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div><h2 className="text-base font-bold text-slate-950">All services <span className="font-normal text-slate-400">({filtered.length})</span></h2><p className="mt-1 text-xs text-slate-500">Search by service, team, system or description.</p></div>
        <div className="w-full lg:w-80"><SearchField value={query} onChange={setQuery} placeholder="Search services..." /></div>
      </div>
      {showFilters && <div className="grid gap-4 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="field-label" htmlFor="f-owner">Owner</label><select id="f-owner" className="control" value={owner} onChange={(e: ChangeEvent<HTMLSelectElement>) => setOwner(e.target.value)}><option value="all">All owners</option>{owners.map((o) => <option key={o}>{o}</option>)}</select></div>
        <div><label className="field-label" htmlFor="f-life">Lifecycle</label><select id="f-life" className="control" value={lifecycle} onChange={(e: ChangeEvent<HTMLSelectElement>) => setLifecycle(e.target.value)}><option value="all">All lifecycle</option>{lifecycles.map((l) => <option key={l}>{l}</option>)}</select></div>
        <div><label className="field-label" htmlFor="f-assessed">Assessment</label><select id="f-assessed" className="control" value={assessed} onChange={(e: ChangeEvent<HTMLSelectElement>) => setAssessed(e.target.value)}><option value="all">All services</option><option value="yes">Assessed</option><option value="no">Not assessed</option></select></div>
        <div className="flex items-end"><button className="secondary-button w-full" onClick={() => { setOwner('all'); setLifecycle('all'); setAssessed('all'); }}>Reset filters</button></div>
      </div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left">
        <thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Owner', 'Lifecycle', 'Maturity', 'Availability', 'Reliability', 'Actions'].map((h) => <th key={h} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{filtered.map((r) => {
          const a = r.assessment;
          const met = a ? sloMet(a) : null;
          return <tr key={r.name} className="group transition hover:bg-slate-50/70">
            <td className="px-5 py-4"><div className="flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-500">{initials(r.name)}</div><div className="min-w-0">{a ? <a className="font-semibold text-slate-800 hover:text-teal-700" href={serviceHref(r.name)}>{r.name}</a> : <p className="font-semibold text-slate-800">{r.name}</p>}<p className="mt-0.5 max-w-[320px] truncate text-xs text-slate-500">{r.description || (r.system !== '—' ? `System ${r.system}` : r.inCatalog ? 'No description' : 'Configured, but missing from the catalog')}</p></div></div></td>
            <td className="px-5 py-4"><p className="text-sm font-medium text-slate-700">{r.owner}</p><p className="mt-1 text-xs text-slate-400">{r.system !== '—' ? r.system : r.type}</p></td>
            <td className="px-5 py-4 text-sm capitalize text-slate-600">{r.lifecycle}</td>
            <td className="px-5 py-4">{a ? <MaturityPill maturity={a.maturity} /> : <span className="text-xs text-slate-400">Not assessed</span>}</td>
            <td className="px-5 py-4 text-sm font-semibold tabular-nums text-slate-700">{a && a.availability !== null ? percent(a.availability) : <span className="font-normal text-slate-400">No data</span>}</td>
            <td className="px-5 py-4">{met === null ? <span className="text-sm text-slate-400">{a ? (a.target === null ? 'No SLO declared' : 'Not measured') : '—'}</span> : <div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${met ? 'bg-emerald-500' : 'bg-rose-500'}`} /><span className="text-sm text-slate-700">{met ? 'SLO met' : 'Action needed'}</span></div>}</td>
            <td className="px-5 py-4"><div className="flex items-center gap-1">
              {a && <a aria-label={`Open ${r.name} assessment`} title="Open assessment" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" href={serviceHref(r.name)}><ExternalLink size={16} /></a>}
              {convertible.has(r.name) && canAdd && <a aria-label={`Edit ${r.name} metrics`} title="Edit metrics and SLO (switches from lab evidence to Prometheus)" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" href={`#/catalog/edit/${encodeURIComponent(r.name)}`}><Pencil size={16} /></a>}
              {editable.has(r.name) && canAdd && <>
                <a aria-label={`Edit ${r.name}`} title="Edit service" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" href={`#/catalog/edit/${encodeURIComponent(r.name)}`}><Pencil size={16} /></a>
                {converted.has(r.name)
                  ? <button aria-label={`Restore lab evidence for ${r.name}`} title="Restore lab evidence" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => onDelete(r.name)}><RotateCcw size={16} /></button>
                  : <button aria-label={`Remove ${r.name}`} title="Remove service" className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" onClick={() => onDelete(r.name)}><Trash2 size={16} /></button>}
              </>}
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
      {filtered.length === 0 && <EmptyState
        title={rows.length ? 'No services match' : 'No services yet'}
        description={rows.length ? 'Try clearing a filter or searching for a different team or service.' : 'Register your first service. It is written as catalog-info.yaml and reliability.yaml in the environment folder.'}
        action={!rows.length && canAdd ? <button className="primary-button" onClick={() => go('#/catalog/new')}><Plus size={16} /> Add service</button> : undefined}
      />}
    </div>
  </div>;
}
