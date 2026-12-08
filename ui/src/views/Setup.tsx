import { AlertTriangle, CheckCircle2, FileText, Plug } from 'lucide-react';
import type { EnvironmentStatus } from '@/types';
import { EmptyState, PageHeader, StatCard } from '@/components';
import { type Workspace } from '@/workspace';

function Integration({ name, state, detail }: { name: string; state: 'ok' | 'down' | 'off' | 'disabled'; detail: string }): JSX.Element {
  const tone = { ok: 'bg-emerald-500', down: 'bg-rose-500', off: 'bg-slate-300', disabled: 'bg-slate-400' }[state];
  const label = { ok: 'Connected', down: 'Unreachable', off: 'Not configured', disabled: 'Disabled' }[state];
  return <div className="surface p-5"><div className="flex items-center justify-between gap-2"><p className="text-sm font-bold text-slate-900">{name}</p><span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600"><span className={`h-2 w-2 rounded-full ${tone}`} />{label}</span></div><p className="mt-3 break-words text-xs leading-5 text-slate-500">{detail}</p></div>;
}

/** What this installation is connected to, which profiles exist and which files have problems. */
export function SetupView({ data }: { data: Workspace }): JSX.Element {
  const status = data.status as EnvironmentStatus;
  const prom = status.integrations.prometheus;
  return <div className="animate-fade-up">
    <PageHeader eyebrow="Installation" title={`Environment ${status.environment}`} description={`${status.mode === 'demo' ? 'Packaged demo with fault injection against demo services.' : 'Own environment, read-only: no load, faults or restarts.'} Configuration is read from ${status.file}.`} />
    <div className="mb-6 grid gap-4 sm:grid-cols-3">
      <StatCard label="Configured services" value={String(status.services.length)} detail={`${status.services.filter((s) => s.inCatalog === false).length} missing from the catalog`} tone="teal" icon={<FileText size={17} />} />
      <StatCard label="Configuration issues" value={String(status.issues.length)} detail={status.issues.length ? 'Services with an issue are not assessed' : 'Every file is valid'} tone={status.issues.length ? 'rose' : 'slate'} icon={status.issues.length ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />} />
      <StatCard label="Network destinations" value={String(status.network.allow.length)} detail="Hosts and ranges the collector may call" icon={<Plug size={17} />} />
    </div>
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Integration name="Prometheus" state={!prom.configured ? 'off' : prom.reachable ? 'ok' : 'down'} detail={!prom.configured ? 'Add spec.integrations.prometheus to platform.yaml. Until then telemetry checks have no evidence and earn no points.' : prom.reachable ? prom.url ?? '' : `${prom.url} does not answer; telemetry checks have no evidence.`} />
      <Integration name="Grafana" state={status.integrations.grafana.configured ? 'ok' : 'off'} detail={status.integrations.grafana.configured ? `${status.integrations.grafana.url} · dashboard links only` : 'Optional. Without it services have no dashboard link; no check depends on it.'} />
      <Integration name="Chaos Lab" state={status.integrations.chaos.enabled ? 'ok' : 'disabled'} detail={status.integrations.chaos.enabled ? 'Packaged demo services only.' : 'Read-only installation. Experiment checks have no evidence unless the profile leaves them out.'} />
      <Integration name="Network policy" state={status.network.allow.length ? 'ok' : 'off'} detail={status.network.allow.length ? status.network.allow.join(', ') : 'spec.network.allow is empty, so no endpoint can be probed.'} />
    </div>
    <div className="surface mb-6 overflow-hidden">
      <div className="border-b border-slate-200 p-4"><h2 className="text-base font-bold text-slate-950">Configuration issues</h2><p className="mt-1 text-xs text-slate-500">Fix the file and the change is picked up within seconds.</p></div>
      {status.issues.length === 0 ? <EmptyState title="No issues" description="Every platform, profile and service file is valid." /> :
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['File', 'Field', 'Value', 'Problem'].map((h) => <th key={h} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{status.issues.map((i, n) => <tr key={n}><td className="px-5 py-3 font-mono text-xs text-slate-700">{i.file}</td><td className="px-5 py-3 font-mono text-xs text-slate-700">{i.field}</td><td className="max-w-[240px] truncate px-5 py-3 font-mono text-xs text-slate-500">{JSON.stringify(i.value)}</td><td className="px-5 py-3 text-xs text-rose-700">{i.message}</td></tr>)}</tbody></table></div>}
    </div>
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="surface overflow-hidden"><div className="border-b border-slate-200 p-4"><h2 className="text-base font-bold text-slate-950">Configured services</h2><p className="mt-1 text-xs text-slate-500">From reliability.yaml files.</p></div>
        {status.services.length === 0 ? <EmptyState title="No services configured" description="Add a service from the Catalog page or write services/<name>/reliability.yaml." /> :
          <ul className="divide-y divide-slate-100">{status.services.map((s) => <li key={s.name} className="flex items-center justify-between gap-3 px-5 py-3"><span className="min-w-0"><span className="text-sm font-semibold text-slate-800">{s.name}</span><span className="block truncate font-mono text-xs text-slate-400">{s.file}</span></span><span className="text-right text-xs text-slate-500">{s.profile}{s.target !== null ? ` · ${(s.target * 100).toFixed(2)}% over ${s.window}` : ''}{s.inCatalog === false && <span className="block text-rose-700">not in catalog</span>}</span></li>)}</ul>}
      </div>
      <div className="surface overflow-hidden"><div className="border-b border-slate-200 p-4"><h2 className="text-base font-bold text-slate-950">Scoring profiles</h2><p className="mt-1 text-xs text-slate-500">Each assessment stores the profile version it was scored with.</p></div>
        <ul className="divide-y divide-slate-100">{status.profiles.map((p) => <li key={p.id} className="px-5 py-3"><div className="flex justify-between gap-3"><span className="text-sm font-semibold text-slate-800">{p.id} <span className="font-normal text-slate-400">{p.version}</span></span><span className="text-xs tabular-nums text-slate-500">{p.checks} checks</span></div>{p.description && <p className="mt-1 text-xs text-slate-500">{p.description}</p>}<p className="mt-1 text-xs text-slate-400">Gates {p.gates.join(', ') || 'none'} · {Object.entries(p.bands).map(([k, v]) => `${k} ${v}`).join(' · ')}</p></li>)}</ul>
      </div>
    </div>
  </div>;
}
