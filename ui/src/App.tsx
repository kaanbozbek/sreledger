import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, Lightbulb, LoaderCircle, Network, Settings2, Zap } from 'lucide-react';
import { api } from '@/api';
import { ConfirmDialog, ErrorBanner, ErrorState, LoadingState, Sidebar, Toast, Topbar, type NavItem, type ViewKey } from '@/components';
import { go, serviceHref, type Workspace } from '@/workspace';
import { CatalogView } from '@/views/Catalog';
import { GraphView } from '@/views/DependencyGraph';
import { InsightsView } from '@/views/Insights';
import { ReliabilityView } from '@/views/Reliability';
import { ServicePage } from '@/views/ServicePage';
import { ChaosView } from '@/views/Chaos';
import { SetupView } from '@/views/Setup';
import { ServiceForm } from '@/views/ServiceForm';

const navigation: NavItem[] = [
  { key: 'catalog', label: 'Catalog', icon: Database, description: 'Service inventory' },
  { key: 'graph', label: 'Catalog Graph', icon: Network, description: 'Dependency map' },
  { key: 'insights', label: 'Tech Insights', icon: Lightbulb, description: 'Engineering checks' },
  { key: 'reliability', label: 'Reliability', icon: Activity, description: 'Maturity and SLOs' },
  { key: 'chaos', label: 'Chaos Lab', icon: Zap, description: 'Controlled experiments' },
  { key: 'environment', label: 'Environment', icon: Settings2, description: 'Integrations and config' },
];

interface Route { view: ViewKey; a: string | null; b: string | null }

function parseHash(): Route {
  const [, view, a, b] = window.location.hash.split('/').map((p) => (p ? decodeURIComponent(p) : p));
  const key = navigation.some((n) => n.key === view) ? (view as ViewKey) : 'reliability';
  return { view: key, a: a || null, b: b || null };
}

export default function App(): JSX.Element {
  const [route, setRoute] = useState<Route>(parseHash);
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [reassessing, setReassessing] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(async (): Promise<Workspace | null> => {
    const [o, s, e, m] = await Promise.allSettled([api.overview(), api.status(), api.entities(), api.manage()]);
    const failed = [o, s, e].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    setError(failed ? String((failed.reason as Error)?.message ?? failed.reason) : null);
    setLoadedAt(new Date().toISOString());
    if (o.status !== 'fulfilled') return null;
    const next: Workspace = {
      services: o.value,
      status: s.status === 'fulfilled' ? s.value : null,
      entities: e.status === 'fulfilled' ? e.value : [],
      manage: m.status === 'fulfilled' ? m.value : null,
    };
    setData((cur) => ({
      services: next.services,
      status: next.status ?? cur?.status ?? null,
      entities: e.status === 'fulfilled' ? next.entities : cur?.entities ?? [],
      manage: next.manage ?? cur?.manage ?? null,
    }));
    return next;
  }, []);

  useEffect(() => {
    const onHash = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    void load();
    const poll = window.setInterval(() => void load(), 30000);
    const clock = window.setInterval(() => tick((n) => n + 1), 15000);
    return () => { window.clearInterval(poll); window.clearInterval(clock); };
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // After a save, wait until the catalog has read the new files and the collector has assessed the service.
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    const started = Date.now();
    const step = async () => {
      if (stopped) return;
      try { await api.refresh(); } catch { /* the next load reports errors */ }
      const w = await load();
      if (stopped) return;
      const assessed = !!w?.services.some((s) => s.name === pending);
      const listed = !!w?.entities.some((e) => e.kind === 'Component' && e.metadata.name === pending);
      if (assessed && listed) {
        setToast({ message: `${pending} is in the catalog and has its first assessment.`, tone: 'ok' });
        setPending(null);
        go(serviceHref(pending));
      } else if (Date.now() - started > 120000) {
        setToast({ message: `${pending} was saved, but ${listed ? 'its assessment' : 'the catalog entry'} has not appeared yet. Check the Environment page for issues.`, tone: 'error' });
        setPending(null);
      } else {
        window.setTimeout(() => void step(), 4000);
      }
    };
    void step();
    return () => { stopped = true; };
  }, [pending, load]);

  async function reassess() {
    setReassessing(true);
    try {
      await api.refresh();
      await load();
      setToast({ message: 'All services reassessed with fresh evidence.', tone: 'ok' });
    } catch (e) {
      setToast({ message: (e as Error).message, tone: 'error' });
    } finally {
      setReassessing(false);
    }
  }

  async function remove(name: string) {
    setRemoving(null);
    const restoring = !!data?.manage?.converted?.includes(name);
    try {
      await api.deleteService(name);
      setToast({ message: restoring
        ? `${name} is measured from the lab evidence again. The metrics configuration was moved to .trash/.`
        : `${name} removed. Its files were moved to .trash/ in the environment folder.`, tone: 'ok' });
      await api.refresh().catch(() => undefined);
      await load();
    } catch (e) {
      setToast({ message: (e as Error).message, tone: 'error' });
    }
  }

  const page = navigation.find((n) => n.key === route.view) ?? navigation[3];
  const status = data?.status ?? null;
  const editable = new Set(data?.manage?.enabled ? [...data.manage.editable, ...(data.manage.convertible ?? [])] : []);
  const restoring = !!removing && !!data?.manage?.converted?.includes(removing);

  function content(): JSX.Element {
    if (!data) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <LoadingState />;
    switch (route.view) {
      case 'catalog':
        if (route.a === 'new' || route.a === 'edit') {
          if (!data.manage) return <LoadingState label="Loading service form" />;
          if (!data.manage.enabled) return <ErrorState message={data.manage.reason ?? 'Editing is disabled.'} />;
          return <ServiceForm
            key={route.b ?? 'new'}
            info={data.manage}
            editName={route.a === 'edit' ? route.b : null}
            onCancel={() => go('#/catalog')}
            onSaved={(name, created) => {
              setPending(name);
              setToast({ message: `${name} ${created ? 'added' : 'updated'}. Waiting for the catalog and the first assessment.`, tone: 'ok' });
              go('#/catalog');
            }}
          />;
        }
        return <CatalogView data={data} onDelete={setRemoving} />;
      case 'graph': return <GraphView data={data} />;
      case 'insights': return <InsightsView data={data} />;
      case 'chaos': return <ChaosView onChanged={() => void load()} notify={(message) => setToast({ message, tone: 'ok' })} />;
      case 'environment': return status ? <SetupView data={data} /> : <LoadingState label="Loading environment" />;
      default: {
        if (route.a) {
          const s = data.services.find((x) => x.name === route.a);
          return s
            ? <ServicePage service={s} focusCheck={route.b} editable={editable.has(s.name)} />
            : <ErrorState message={`No assessment for ${route.a}. It may be missing from the catalog or have a configuration issue; see the Environment page.`} />;
        }
        return <ReliabilityView data={data} onReassess={() => void reassess()} reassessing={reassessing} />;
      }
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <Sidebar navigation={navigation} activeView={route.view} isOpen={navOpen} onNavigate={(v) => { go(`#/${v}`); setNavOpen(false); }} onClose={() => setNavOpen(false)} status={status} loadedAt={loadedAt} organization="SRE Ledger" />
      <div className="min-h-screen lg:pl-[248px]">
        <Topbar organization={status?.environment ?? 'SRE Ledger'} page={page} onMenu={() => setNavOpen(true)} loadedAt={loadedAt} error={!!error && !!data} mode={status?.mode ?? null} />
        <main className="mx-auto max-w-[1600px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
          {error && data && <ErrorBanner message={error} onRetry={() => void load()} />}
          {pending && <div role="status" className="mb-5 flex items-center gap-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"><LoaderCircle size={17} className="animate-spin" /><span>Registering <strong>{pending}</strong>: waiting for the catalog to read the new files and for the first assessment.</span></div>}
          {content()}
        </main>
      </div>
      {removing && (restoring
        ? <ConfirmDialog title={`Restore lab evidence for ${removing}?`} confirmLabel="Restore lab evidence" onCancel={() => setRemoving(null)} onConfirm={() => void remove(removing)} body={<>{removing} goes back to being scored from the lab's own evidence, including its chaos experiment checks. The Prometheus queries and targets set in the form are moved to <code className="text-slate-700">.trash/</code>. The service stays in the catalog.</>} />
        : <ConfirmDialog danger title={`Remove ${removing}?`} confirmLabel="Remove service" onCancel={() => setRemoving(null)} onConfirm={() => void remove(removing)} body={<>The service leaves the catalog and is no longer assessed. Its files are moved to <code className="text-slate-700">.trash/</code> in the environment folder, so they can be restored by hand. Stored assessment history is kept.</>} />)}
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
    </div>
  );
}
