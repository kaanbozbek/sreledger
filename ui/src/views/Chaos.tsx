import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Info, Play, RotateCcw, ShieldCheck, ShieldOff, Square } from 'lucide-react';
import { api } from '@/api';
import type { ChaosState, Experiment, Phase } from '@/types';
import { exact, percent, relative } from '@/format';
import { ConfirmDialog, EmptyState, ErrorBanner, LoadingState, PageHeader } from '@/components';

const phase = (p?: Phase) => (p ? `${percent(p.availability, 1)} · p95 ${p.p95_ms === null ? '—' : `${Math.round(p.p95_ms)} ms`}` : '—');

export function ChaosView({ onChanged, notify }: { onChanged: () => void; notify: (message: string) => void }): JSX.Element {
  const [state, setState] = useState<ChaosState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [service, setService] = useState('');
  const [scenario, setScenario] = useState('');
  const [seconds, setSeconds] = useState(12);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api.chaos();
      setState(s);
      setError(null);
      setService((v) => v || Object.keys(s.experiments)[0] || '');
      setScenario((v) => {
        const next = v || Object.keys(s.scenarios)[0] || '';
        if (!v && next) setSeconds(s.scenarios[next]?.duration_seconds.default ?? 12);
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!state?.active) return;
    const t = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(t);
  }, [state?.active, load]);

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setDialog(false);
    try {
      await action();
      await load();
      onChanged();
      notify(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const header = (badge: JSX.Element | null) => <PageHeader eyebrow="Controlled resilience" title="Chaos Lab" description="Run bounded, observable experiments against the packaged demo services and keep the evidence of recovery." actions={badge ?? undefined} />;

  if (!state && !error) return <div>{header(null)}<LoadingState label="Loading experiments" /></div>;
  if (state && !state.enabled) {
    return <div className="animate-fade-up">{header(<div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"><ShieldOff size={14} /> Disabled · read-only</div>)}
      <div className="surface p-6"><div className="flex items-start gap-4"><div className="rounded-lg bg-slate-100 p-2.5 text-slate-600"><ShieldOff size={18} /></div><div className="max-w-2xl text-sm leading-6 text-slate-600"><p className="font-bold text-slate-900">Experiments are disabled in this environment</p><p className="mt-1">This installation is read-only. Fault injection, load and restarts exist only in the packaged demo, and only against its demo services. Adding a service to the catalog never grants these rights. Checks that need experiment evidence stay without evidence unless the scoring profile leaves them out.</p></div></div></div>
    </div>;
  }

  const info = state?.scenarios[scenario];
  const runs: Experiment[] = state ? Object.values(state.experiments).flat().sort((a, b) => Date.parse(b.started) - Date.parse(a.started)) : [];
  const bounds = info?.duration_seconds;
  const durations = bounds ? [...new Set([bounds.minimum, bounds.default, Math.min(bounds.maximum, 30), bounds.maximum])].filter((d) => d >= bounds.minimum && d <= bounds.maximum).sort((a, b) => a - b) : [];
  const running = !!state?.active;

  return <div className="animate-fade-up">
    {header(<div className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold ${running ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}><span className={`h-2 w-2 rounded-full ${running ? 'animate-pulse-soft bg-amber-500' : 'bg-emerald-500'}`} />{running ? `Running ${state?.active?.scenario} on ${state?.active?.service}` : 'Idle · safe to run'}</div>)}
    {error && <ErrorBanner message={error} onRetry={() => void load()} />}
    {state && <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        <div className="surface p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4"><div><p className="text-base font-bold text-slate-950">Run an experiment</p><p className="mt-1 text-sm text-slate-500">Choose a demo target and a bounded scenario. Faults are removed when the run ends.</p></div><div className="rounded-lg bg-amber-50 p-2.5 text-amber-700"><ShieldCheck size={18} /></div></div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div><label className="field-label" htmlFor="c-target">Target service</label><select id="c-target" className="control" value={service} onChange={(e) => setService(e.target.value)} disabled={running}>{Object.keys(state.experiments).map((n) => <option key={n}>{n}</option>)}</select></div>
            <div><p className="field-label">Duration</p><div className="flex h-10 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">{durations.map((d) => <button key={d} aria-pressed={seconds === d} className={`h-8 flex-1 rounded-md text-xs font-semibold transition ${seconds === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`} onClick={() => setSeconds(d)} disabled={running}>{d}s</button>)}</div></div>
          </div>
          <div className="mt-6"><p className="field-label">Scenario</p><div className="grid gap-3 sm:grid-cols-2">{Object.entries(state.scenarios).map(([key, s]) => <button key={key} onClick={() => { setScenario(key); setSeconds(s.duration_seconds.default); }} disabled={running} aria-pressed={scenario === key} className={`rounded-xl border p-4 text-left transition ${scenario === key ? 'border-teal-500 bg-teal-50/60 ring-2 ring-teal-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}><div className="flex items-start gap-3"><span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${scenario === key ? 'border-teal-600 bg-teal-600' : 'border-slate-300'}`}>{scenario === key && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span><div><p className="text-sm font-semibold text-slate-800">{s.name}</p><p className="mt-1 text-xs leading-5 text-slate-500">{s.hypothesis}</p></div></div></button>)}</div></div>
          <div className="mt-6 flex flex-col gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-600"><Info size={16} className="text-teal-700" /><span>Impact is bounded to <strong>{service || '—'}</strong> for <strong>{seconds}s</strong>.</span></div>
            {running
              ? <button className="secondary-button border-rose-200 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => void act(api.stop, 'Experiment stopped and faults removed.')}><Square size={15} /> Stop experiment</button>
              : <button className="primary-button" onClick={() => setDialog(true)} disabled={busy || !service || !scenario}><Play size={15} fill="currentColor" /> Run experiment</button>}
          </div>
        </div>
        <div className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-base font-bold text-slate-950">Experiment history</p><p className="mt-1 text-xs text-slate-500">Availability and p95 latency before, during and after each run.</p></div><span className="text-xs font-semibold text-slate-400">{runs.length} runs</span></div>
          {runs.length === 0 ? <EmptyState title="No experiments yet" description="Runs appear here with their measured steady state and recovery." /> :
            <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left">
              <thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Experiment', 'Result', 'Before', 'During', 'After', 'Completed'].map((h) => <th key={h} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">{runs.slice(0, 50).map((r) => <tr key={r.id} className="transition hover:bg-slate-50/70">
                <td className="px-5 py-4"><p className="text-sm font-semibold text-slate-800">{state.scenarios[r.scenario]?.name ?? r.scenario}</p><p className="mt-1 text-xs text-slate-400">{r.service} · {r.duration}s</p></td>
                <td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${r.status === 'PASS' ? 'text-emerald-700' : r.status === 'FAIL' || r.status === 'ERROR' ? 'text-rose-700' : 'text-slate-500'}`}>{r.status === 'PASS' && <CheckCircle2 size={14} />}{r.status === 'PASS' ? 'Recovered' : r.status === 'FAIL' ? 'Failed' : r.status === 'ERROR' ? 'Error' : r.status === 'STOPPED' ? 'Stopped' : r.status}</span>{r.error && <p className="mt-1 max-w-[220px] truncate text-xs text-slate-400" title={r.error}>{r.error}</p>}</td>
                <td className="px-5 py-4 text-xs tabular-nums text-slate-600">{phase(r.before)}</td>
                <td className="px-5 py-4 text-xs tabular-nums text-slate-600">{phase(r.during)}</td>
                <td className="px-5 py-4 text-xs tabular-nums text-slate-600">{phase(r.after)}</td>
                <td className="px-5 py-4 text-xs text-slate-500" title={exact(r.ended)}>{relative(r.ended)}</td>
              </tr>)}</tbody>
            </table></div>}
        </div>
      </div>
      <div className="space-y-5">
        <div className="surface p-5"><div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Run safety</p><CheckCircle2 size={18} className="text-emerald-600" /></div><ul className="mt-4 space-y-3 text-xs leading-5 text-slate-600"><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />Packaged demo targets only</li><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />One experiment at a time</li><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />Automatic cleanup after the duration</li></ul></div>
        <div className="surface border-amber-200 bg-amber-50/40 p-5"><div className="flex items-center gap-2 text-sm font-bold text-amber-900"><AlertTriangle size={17} /> Before you run</div><p className="mt-3 text-xs leading-5 text-amber-800">{info ? `Aborts on: ${info.abort_conditions}` : 'Stop the experiment if recovery signals do not return.'}</p><button className="secondary-button mt-4 w-full border-amber-200 bg-white text-amber-900 hover:bg-amber-50" disabled={busy || running} onClick={() => void act(api.reset, 'All demo services restored to defaults.')}><RotateCcw size={15} /> Restore service defaults</button></div>
        {info && <div className="surface p-5"><p className="text-sm font-bold text-slate-900">Selected profile</p><div className="mt-4 space-y-3 text-xs">
          <div className="flex justify-between gap-4"><span className="text-slate-500">Target</span><span className="font-semibold text-slate-700">{service}</span></div>
          <div className="flex justify-between gap-4"><span className="text-slate-500">Scenario</span><span className="font-semibold text-slate-700">{info.name}</span></div>
          <div className="flex justify-between gap-4"><span className="text-slate-500">Duration</span><span className="font-semibold text-slate-700">{seconds} seconds</span></div>
          <div className="border-t border-slate-100 pt-3"><p className="text-slate-500">Steady state</p><p className="mt-1 leading-5 text-slate-700">{info.steady_state}</p></div>
          <div><p className="text-slate-500">Passes when</p><p className="mt-1 leading-5 text-slate-700">{info.success_criteria}</p></div>
          <div><p className="text-slate-500">Cleanup</p><p className="mt-1 leading-5 text-slate-700">{info.cleanup}</p></div>
        </div></div>}
      </div>
    </div>}
    {dialog && info && <ConfirmDialog title="Confirm resilience experiment" confirmLabel="Confirm run" onCancel={() => setDialog(false)} onConfirm={() => void act(() => api.run(service, scenario, seconds), `${info.name} started on ${service}.`)} body={<>You are about to inject <strong className="text-slate-700">{info.name.toLowerCase()}</strong> into <strong className="text-slate-700">{service}</strong> for {seconds} seconds. The fault is removed automatically and the result is stored in history.</>} />}
  </div>;
}
