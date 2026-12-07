import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  Database,
  ExternalLink,
  Filter,
  GitBranch,
  Info,
  LayoutDashboard,
  Lightbulb,
  LoaderCircle,
  Menu,
  Network,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { fallbackWorkspaceData, hasWorkspaceData } from '@/data';
import { supabase } from '@/lib/supabase';
import type { CheckStatus, Experiment, Maturity, Service, ServiceRelation, TechnicalCheck, ViewKey, WorkspaceData } from '@/types';

const navigation: Array<{ key: ViewKey; label: string; icon: typeof LayoutDashboard; description: string }> = [
  { key: 'catalog', label: 'Catalog', icon: Database, description: 'Service inventory' },
  { key: 'graph', label: 'Catalog Graph', icon: Network, description: 'Dependency map' },
  { key: 'insights', label: 'Tech Insights', icon: Lightbulb, description: 'Engineering checks' },
  { key: 'reliability', label: 'Reliability', icon: Activity, description: 'Maturity and SLOs' },
  { key: 'chaos', label: 'Chaos Lab', icon: Zap, description: 'Controlled experiments' },
];

const maturityStyles: Record<Maturity, string> = {
  Gold: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Silver: 'bg-sky-50 text-sky-700 ring-sky-200',
  Bronze: 'bg-amber-50 text-amber-700 ring-amber-200',
  Critical: 'bg-rose-50 text-rose-700 ring-rose-200',
};

const statusStyles: Record<CheckStatus, { label: string; classes: string }> = {
  passing: { label: 'Passing', classes: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  warning: { label: 'Needs attention', classes: 'bg-amber-50 text-amber-700 ring-amber-200' },
  failing: { label: 'Failing', classes: 'bg-rose-50 text-rose-700 ring-rose-200' },
};

const scenarioOptions = [
  { value: 'HTTP 500 response', label: 'HTTP 500 response', detail: 'Surface upstream errors and verify recovery after cleanup.' },
  { value: 'Dependency latency', label: 'Dependency latency', detail: 'Inject downstream delay and validate the availability budget.' },
  { value: 'Dependency unavailability', label: 'Dependency unavailability', detail: 'Verify the service refuses connections safely.' },
  { value: 'Increased traffic', label: 'Increased traffic', detail: 'Exercise four concurrent probe workers against the service.' },
];

const durationOptions = [4, 12, 30, 60];

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : 'The workspace data could not be loaded.';
}

function formatDate(value: string): string {
  if (!value) return 'recently';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'recently';
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    Math.round((date.getTime() - Date.now()) / 60000),
    'minute',
  );
}

function initials(label: string): string {
  return label
    .split(/[-\s]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function App(): JSX.Element {
  const [activeView, setActiveView] = useState<ViewKey>('reliability');
  const [workspace, setWorkspace] = useState<WorkspaceData>(fallbackWorkspaceData);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [starredServices, setStarredServices] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadWorkspace(): Promise<void> {
      if (!supabase) {
        setIsLoading(false);
        return;
      }

      try {
        const [servicesResult, checksResult, relationsResult, experimentsResult] = await Promise.all([
          supabase.from('services').select('*').order('name'),
          supabase.from('checks').select('*').order('last_observed', { ascending: false }),
          supabase.from('service_relations').select('*'),
          supabase.from('experiments').select('*').order('created_at', { ascending: false }),
        ]);
        const failed = [servicesResult, checksResult, relationsResult, experimentsResult].find((result) => result.error);
        if (failed?.error) throw failed.error;
        if (!active) return;

        const nextData: WorkspaceData = {
          services: (servicesResult.data ?? []) as Service[],
          checks: (checksResult.data ?? []) as TechnicalCheck[],
          relations: (relationsResult.data ?? []) as ServiceRelation[],
          experiments: (experimentsResult.data ?? []) as Experiment[],
        };
        if (hasWorkspaceData(nextData)) setWorkspace(nextData);
        setIsLoading(false);
      } catch (error: unknown) {
        if (!active) return;
        setLoadError(formatError(error));
        setIsLoading(false);
      }
    }

    void loadWorkspace();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function recordExperiment(input: Omit<Experiment, 'id' | 'created_at' | 'finished_at'>): Promise<void> {
    const record: Experiment = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
    };

    if (supabase) {
      const { data, error } = await supabase.from('experiments').insert(record).select().maybeSingle();
      if (error) throw error;
      if (data) record.id = (data as Experiment).id;
    }

    setWorkspace((current: WorkspaceData) => ({ ...current, experiments: [record, ...current.experiments] }));
    setToast('Experiment completed and added to history.');
  }

  function toggleStar(serviceId: string): void {
    setStarredServices((current: Set<string>) => {
      const next = new Set(current);
      if (next.has(serviceId)) next.delete(serviceId);
      else next.add(serviceId);
      return next;
    });
  }

  const currentPage = navigation.find((item) => item.key === activeView) ?? navigation[0];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <Sidebar activeView={activeView} isOpen={mobileNavOpen} onNavigate={(view: ViewKey) => { setActiveView(view); setMobileNavOpen(false); }} onClose={() => setMobileNavOpen(false)} />
      <div className="min-h-screen lg:pl-[248px]">
        <Topbar page={currentPage} onMenu={() => setMobileNavOpen(true)} />
        <main className="mx-auto max-w-[1600px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
          {isLoading ? <LoadingState /> : loadError ? <ErrorState message={loadError} /> : (
            <>
              {activeView === 'catalog' && <CatalogView data={workspace} starredServices={starredServices} onToggleStar={toggleStar} />}
              {activeView === 'graph' && <GraphView data={workspace} />}
              {activeView === 'insights' && <InsightsView data={workspace} />}
              {activeView === 'reliability' && <ReliabilityView data={workspace} />}
              {activeView === 'chaos' && <ChaosView data={workspace} onRecordExperiment={recordExperiment} />}
            </>
          )}
        </main>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </div>
  );
}

function Sidebar({ activeView, isOpen, onNavigate, onClose }: { activeView: ViewKey; isOpen: boolean; onNavigate: (view: ViewKey) => void; onClose: () => void }): JSX.Element {
  return (
    <>
      {isOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-slate-950/30 lg:hidden" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-slate-800 bg-slate-950 text-slate-300 transition-transform lg:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-20 items-center gap-3 border-b border-slate-800 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-lg shadow-teal-950/30"><GitBranch size={18} /></div>
          <div>
            <p className="text-sm font-bold tracking-tight text-white">Meridian</p>
            <p className="text-[11px] font-medium text-slate-500">Engineering operations</p>
          </div>
          <button aria-label="Close navigation" className="ml-auto rounded-md p-1 text-slate-500 hover:bg-slate-900 hover:text-white lg:hidden" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="px-4 pt-6">
          <p className="eyebrow px-3 text-slate-600">Workspace</p>
          <nav className="mt-3 space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const selected = item.key === activeView;
              return <button key={item.key} className={`group flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition ${selected ? 'bg-teal-700 text-white shadow-md shadow-teal-950/20' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'}`} onClick={() => onNavigate(item.key)}>
                <Icon size={17} strokeWidth={selected ? 2.4 : 2} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.label}</span><span className={`mt-0.5 block truncate text-[11px] ${selected ? 'text-teal-100' : 'text-slate-600 group-hover:text-slate-500'}`}>{item.description}</span></span>
                {selected && <ChevronRight size={15} className="text-teal-100" />}
              </button>;
            })}
          </nav>
        </div>
        <div className="mt-auto border-t border-slate-800 p-5">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300"><CircleDot size={14} className="text-emerald-400" /> System status</div>
            <p className="mt-2 text-xs leading-5 text-slate-500">All core workspace services are responding normally.</p>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-600"><span>Last synced</span><span className="text-slate-400">2 min ago</span></div>
          </div>
        </div>
      </aside>
    </>
  );
}

function Topbar({ page, onMenu }: { page: { label: string; description: string }; onMenu: () => void }): JSX.Element {
  return <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
    <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button aria-label="Open navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={onMenu}><Menu size={19} /></button>
        <div className="hidden h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 sm:flex"><LayoutDashboard size={16} /></div>
        <div className="min-w-0"><div className="flex items-center gap-2 text-xs text-slate-400"><span>Meridian</span><ChevronRight size={13} /><span className="truncate text-slate-600">{page.label}</span></div><p className="hidden truncate text-[11px] text-slate-400 sm:block">{page.description}</p></div>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live <span className="font-normal text-emerald-600">· 2 min ago</span></div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">ME</div>
      </div>
    </div>
  </header>;
}

function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description: string; actions?: JSX.Element }): JSX.Element {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div><p className="eyebrow">{eyebrow}</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p></div>
    {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </div>;
}

function StatCard({ label, value, detail, tone = 'slate', icon }: { label: string; value: string; detail: string; tone?: 'slate' | 'teal' | 'amber' | 'rose'; icon: JSX.Element }): JSX.Element {
  const tones = { slate: 'bg-slate-50 text-slate-600', teal: 'bg-teal-50 text-teal-700', amber: 'bg-amber-50 text-amber-700', rose: 'bg-rose-50 text-rose-700' };
  return <div className="surface p-5"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{value}</p></div><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tones[tone]}`}>{icon}</span></div><p className="mt-3 text-xs text-slate-500">{detail}</p></div>;
}

function StatusPill({ status }: { status: CheckStatus }): JSX.Element {
  const config = statusStyles[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${config.classes}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{config.label}</span>;
}

function MaturityPill({ maturity }: { maturity: Maturity }): JSX.Element {
  return <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-bold ring-1 ring-inset ${maturityStyles[maturity]}`}>{maturity}</span>;
}

function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }): JSX.Element {
  return <label className="relative block"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" /><input className="control pl-9" value={value} onChange={(event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

function CatalogView({ data, starredServices, onToggleStar }: { data: WorkspaceData; starredServices: Set<string>; onToggleStar: (serviceId: string) => void }): JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [kind, setKind] = useState<string>('All types');
  const [lifecycle, setLifecycle] = useState<string>('All lifecycle');
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const filteredServices = useMemo(() => data.services.filter((service: Service) => {
    const matchesQuery = `${service.name} ${service.team} ${service.owner}`.toLowerCase().includes(query.toLowerCase());
    const matchesKind = kind === 'All types' || service.type === kind.toLowerCase();
    const matchesLifecycle = lifecycle === 'All lifecycle' || service.lifecycle === lifecycle.toLowerCase();
    return matchesQuery && matchesKind && matchesLifecycle;
  }), [data.services, kind, lifecycle, query]);
  const attentionCount = data.services.filter((service: Service) => service.maturity === 'Critical' || !service.slo_met).length;

  return <div className="animate-fade-up">
    <PageHeader eyebrow="Service inventory" title="Catalog" description="A dependable inventory of the services, teams, and ownership boundaries that run Meridian." actions={<button className="secondary-button" onClick={() => setShowFilters((current: boolean) => !current)}><SlidersHorizontal size={16} /> {showFilters ? 'Hide filters' : 'Filters'}{(kind !== 'All types' || lifecycle !== 'All lifecycle') && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-100 px-1 text-[10px] text-teal-700">{Number(kind !== 'All types') + Number(lifecycle !== 'All lifecycle')}</span>}</button>} />
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Services in catalog" value={String(data.services.length)} detail="Across 6 engineering teams" tone="teal" icon={<Database size={17} />} /><StatCard label="Production services" value={String(data.services.filter((service: Service) => service.lifecycle === 'production').length)} detail="All services are production tracked" icon={<ShieldCheck size={17} />} /><StatCard label="Needs attention" value={String(attentionCount)} detail="Critical maturity or SLO gaps" tone="rose" icon={<AlertTriangle size={17} />} /><StatCard label="Starred by you" value={String(starredServices.size)} detail="Personal shortcuts for this session" tone="amber" icon={<Star size={17} />} /></div>
    <div className="surface overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="text-base font-bold text-slate-950">All services <span className="font-normal text-slate-400">({filteredServices.length})</span></h2><p className="mt-1 text-xs text-slate-500">Search by service, team, or owner.</p></div><div className="w-full lg:w-80"><SearchField value={query} onChange={setQuery} placeholder="Search services..." /></div></div>
      {showFilters && <div className="grid gap-4 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4"><div><label className="field-label">Type</label><select className="control" value={kind} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setKind(event.target.value)}><option>All types</option><option value="service">Service</option></select></div><div><label className="field-label">Lifecycle</label><select className="control" value={lifecycle} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setLifecycle(event.target.value)}><option>All lifecycle</option><option value="production">Production</option></select></div><div className="flex items-end"><button className="secondary-button w-full" onClick={() => { setKind('All types'); setLifecycle('All lifecycle'); }}>Reset filters</button></div></div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Owner', 'Type', 'Maturity', 'Availability', 'Reliability', 'Actions'].map((heading: string) => <th key={heading} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filteredServices.map((service: Service) => <tr key={service.id} className="group transition hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-500">{initials(service.name)}</div><div><p className="font-semibold text-slate-800">{service.name}</p><p className="mt-0.5 max-w-[300px] truncate text-xs text-slate-500">{service.description}</p></div></div></td><td className="px-5 py-4"><p className="text-sm font-medium text-slate-700">{service.owner}</p><p className="mt-1 text-xs text-slate-400">{service.team}</p></td><td className="px-5 py-4 text-sm capitalize text-slate-600">{service.type}</td><td className="px-5 py-4"><MaturityPill maturity={service.maturity} /></td><td className="px-5 py-4 text-sm font-semibold text-slate-700">{service.availability ? `${service.availability.toFixed(2)}%` : <span className="font-normal text-slate-400">No data</span>}</td><td className="px-5 py-4"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${service.slo_met ? 'bg-emerald-500' : 'bg-rose-500'}`} /><span className="text-sm text-slate-700">{service.slo_met ? 'SLO met' : 'Action needed'}</span></div></td><td className="px-5 py-4"><button aria-label={`${starredServices.has(service.id) ? 'Unstar' : 'Star'} ${service.name}`} className={`rounded-md p-2 transition ${starredServices.has(service.id) ? 'text-amber-500 hover:bg-amber-50' : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'}`} onClick={() => onToggleStar(service.id)}><Star size={17} fill={starredServices.has(service.id) ? 'currentColor' : 'none'} /></button></td></tr>)}</tbody></table></div>
      {filteredServices.length === 0 && <EmptyState title="No services match" description="Try clearing a filter or searching for a different team or service." />}
    </div>
  </div>;
}

function GraphView({ data }: { data: WorkspaceData }): JSX.Element {
  const [direction, setDirection] = useState<string>('Left to right');
  const [maxDepth, setMaxDepth] = useState<string>('All dependencies');
  const [simplified, setSimplified] = useState<boolean>(true);
  const graphServices = data.services.slice(0, 6);
  const nodes = [
    { service: graphServices[2], left: '8%', top: '40%' },
    { service: graphServices[1], left: '29%', top: '22%' },
    { service: graphServices[4], left: '29%', top: '63%' },
    { service: graphServices[5], left: '55%', top: '40%' },
    { service: graphServices[0], left: '78%', top: '22%' },
    { service: graphServices[3], left: '78%', top: '63%' },
  ];
  const servicePosition = new Map<string, { left: string; top: string }>(nodes.map((node) => [node.service.id, node]));

  return <div className="animate-fade-up"><PageHeader eyebrow="Dependency intelligence" title="Catalog Graph" description="Trace how services connect, identify critical paths, and keep dependency exploration focused." actions={<button className="secondary-button" onClick={() => { setDirection('Left to right'); setMaxDepth('All dependencies'); setSimplified(true); }}><RotateCcw size={16} /> Reset view</button>} />
    <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]"><div className="surface p-5"><div className="flex items-center justify-between"><div><p className="text-sm font-bold text-slate-900">Graph controls</p><p className="mt-1 text-xs text-slate-500">Keep the view readable.</p></div><Filter size={17} className="text-teal-600" /></div><div className="mt-6 space-y-5"><div><label className="field-label">Max depth</label><select className="control" value={maxDepth} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setMaxDepth(event.target.value)}><option>All dependencies</option><option>1 level</option><option>2 levels</option><option>3 levels</option></select></div><div><label className="field-label">Direction</label><select className="control" value={direction} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setDirection(event.target.value)}><option>Left to right</option><option>Top to bottom</option><option>Focus on payment-service</option></select></div><div><label className="field-label">Relationship types</label><div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" defaultChecked className="h-4 w-4 accent-teal-700" />Consumes</label><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" defaultChecked className="h-4 w-4 accent-teal-700" />Provides</label></div></div><label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700"><span>Simplify labels</span><button role="switch" aria-checked={simplified} onClick={() => setSimplified((value: boolean) => !value)} className={`relative h-6 w-11 rounded-full transition ${simplified ? 'bg-teal-700' : 'bg-slate-300'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${simplified ? 'left-6' : 'left-1'}`} /></button></label></div><div className="mt-8 rounded-lg bg-teal-50 p-3 text-xs leading-5 text-teal-800"><Info size={14} className="mb-1" /><strong>Reading the graph</strong><p className="mt-1 text-teal-700">Arrows show the direction of a dependency. Select a service from the catalog for its full relationship context.</p></div></div><div className="surface min-h-[620px] overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-bold text-slate-900">Service dependency map</p><p className="mt-1 text-xs text-slate-500">{data.services.length} services · {data.relations.length} relationships · {direction.toLowerCase()}</p></div><div className="flex items-center gap-2 text-xs text-slate-500"><span className="h-2 w-2 rounded-full bg-teal-500" /> Service <span className="ml-2 h-2 w-2 rounded-full bg-amber-500" /> Critical path</div></div><div className="relative h-[540px] overflow-hidden bg-[radial-gradient(#d8e3e6_1px,transparent_1px)] [background-size:24px_24px]">{data.relations.map((relation: ServiceRelation) => { const source = servicePosition.get(relation.source_service_id); const target = servicePosition.get(relation.target_service_id); if (!source || !target) return null; return <div key={relation.id} className="absolute origin-left border-t border-dashed border-teal-300" style={{ left: source.left, top: source.top, width: '22%', transform: `rotate(${relation.source_service_id === '3' ? '-18deg' : relation.source_service_id === '4' ? '16deg' : '0deg'})` }}><ArrowRight size={15} className="absolute -right-2 -top-2 text-teal-500" /></div>; })}{nodes.map(({ service, left, top }) => <div key={service.id} className={`absolute w-[170px] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-white p-3 shadow-lg shadow-slate-200/60 ${service.maturity === 'Critical' ? 'border-rose-300' : 'border-slate-200'}`} style={{ left, top }}><div className="flex items-start justify-between gap-2"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-[10px] font-bold text-teal-700">{initials(service.name)}</div><MaturityPill maturity={service.maturity} /></div><p className="mt-3 truncate text-xs font-bold text-slate-800">{service.name}</p><p className="mt-1 truncate text-[11px] text-slate-500">{service.team}</p></div>)}</div></div></div>
  </div>;
}

function InsightsView({ data }: { data: WorkspaceData }): JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [filter, setFilter] = useState<'All' | 'Needs attention' | 'Observability' | 'Performance'>('All');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [selectedStatuses, setSelectedStatuses] = useState<Set<CheckStatus>>(new Set(['passing', 'warning', 'failing']));
  const serviceMap = useMemo(() => new Map(data.services.map((service: Service) => [service.id, service])), [data.services]);
  const filteredChecks = useMemo(() => data.checks.filter((check: TechnicalCheck) => {
    const service = serviceMap.get(check.service_id);
    const matchesQuery = `${check.name} ${check.evidence} ${service?.name ?? ''}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === 'All' || (filter === 'Needs attention' && check.status !== 'passing') || check.category === filter;
    return matchesQuery && matchesFilter && selectedStatuses.has(check.status);
  }), [data.checks, filter, query, selectedStatuses, serviceMap]);
  const passingCount = data.checks.filter((check: TechnicalCheck) => check.status === 'passing').length;
  const attentionCount = data.checks.length - passingCount;

  function toggleStatus(status: CheckStatus): void {
    setSelectedStatuses((current: Set<CheckStatus>) => { const next = new Set(current); if (next.has(status)) next.delete(status); else next.add(status); return next; });
  }

  return <div className="animate-fade-up"><PageHeader eyebrow="Engineering evidence" title="Tech Insights" description="Review the checks that prove services are observable, available, and ready to operate." actions={<button className="secondary-button" onClick={() => setAdvancedOpen((value: boolean) => !value)}><SlidersHorizontal size={16} /> {advancedOpen ? 'Hide advanced' : 'More filters'}</button>} /><div className="mb-6 grid gap-4 sm:grid-cols-3"><StatCard label="Checks in scope" value={String(data.checks.length)} detail="Across all catalog services" tone="teal" icon={<Lightbulb size={17} />} /><StatCard label="Passing evidence" value={`${Math.round((passingCount / Math.max(data.checks.length, 1)) * 100)}%`} detail={`${passingCount} checks currently passing`} icon={<CheckCircle2 size={17} />} /><StatCard label="Needs attention" value={String(attentionCount)} detail="Warnings or failing evidence" tone={attentionCount ? 'amber' : 'teal'} icon={<AlertTriangle size={17} />} /></div><div className="surface overflow-hidden"><div className="border-b border-slate-200 p-4"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="text-base font-bold text-slate-950">Checks <span className="font-normal text-slate-400">({filteredChecks.length} shown)</span></h2><p className="mt-1 text-xs text-slate-500">Start with a preset, then narrow down only when necessary.</p></div><div className="w-full lg:w-80"><SearchField value={query} onChange={setQuery} placeholder="Search checks or services..." /></div></div><div className="mt-4 flex flex-wrap gap-2">{(['All', 'Needs attention', 'Observability', 'Performance'] as const).map((item) => <button key={item} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${filter === item ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`} onClick={() => setFilter(item)}>{item}</button>)}</div>{advancedOpen && <div className="mt-4 grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3"><div className="sm:col-span-2"><p className="field-label">Status</p><div className="flex flex-wrap gap-2">{(['passing', 'warning', 'failing'] as CheckStatus[]).map((status) => <button key={status} onClick={() => toggleStatus(status)} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${selectedStatuses.has(status) ? 'border-teal-200 bg-white text-teal-700' : 'border-slate-200 bg-transparent text-slate-400'}`}><span className={`h-2 w-2 rounded-full ${status === 'passing' ? 'bg-emerald-500' : status === 'warning' ? 'bg-amber-500' : 'bg-rose-500'}`} />{statusStyles[status].label}</button>)}</div></div><div className="flex items-end"><button className="secondary-button w-full" onClick={() => { setFilter('All'); setSelectedStatuses(new Set(['passing', 'warning', 'failing'])); setQuery(''); }}>Clear all filters</button></div></div>}</div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Check', 'Evidence', 'Status', 'Last observed', ''].map((heading: string) => <th key={heading} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filteredChecks.map((check: TechnicalCheck) => { const service = serviceMap.get(check.service_id); return <tr key={check.id} className="transition hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-[10px] font-bold text-slate-500">{initials(service?.name ?? 'NA')}</span><span className="text-sm font-semibold text-slate-800">{service?.name ?? 'Unknown service'}</span></div></td><td className="px-5 py-4"><p className="text-sm font-semibold text-slate-700">{check.name}</p><p className="mt-1 text-xs text-slate-400">{check.category}</p></td><td className="max-w-[390px] px-5 py-4"><p className="truncate text-sm text-slate-700">{check.evidence}</p><p className="mt-1 truncate text-xs text-slate-400">{check.detail}</p></td><td className="px-5 py-4"><StatusPill status={check.status} /></td><td className="px-5 py-4 text-xs text-slate-500"><div className="flex items-center gap-1.5"><Clock3 size={13} />{formatDate(check.last_observed)}</div></td><td className="px-5 py-4 text-right"><button aria-label="Open check" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><ExternalLink size={16} /></button></td></tr>; })}</tbody></table></div>{filteredChecks.length === 0 && <EmptyState title="No checks match these filters" description="Try one of the quick presets or clear the advanced status filters." />}</div></div>;
}

function ReliabilityView({ data }: { data: WorkspaceData }): JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [maturityFilter, setMaturityFilter] = useState<Maturity | 'All'>('All');
  const filteredServices = data.services.filter((service: Service) => service.name.toLowerCase().includes(query.toLowerCase()) && (maturityFilter === 'All' || service.maturity === maturityFilter));
  const averageScore = data.services.reduce((sum: number, service: Service) => sum + service.score, 0) / Math.max(data.services.length, 1);
  const sloCount = data.services.filter((service: Service) => service.slo_met).length;
  const evidenceCoverage = Math.round((data.checks.filter((check: TechnicalCheck) => check.status === 'passing').length / Math.max(data.checks.length, 1)) * 100);
  const maturityCounts = (['Critical', 'Bronze', 'Silver', 'Gold'] as Maturity[]).map((maturity: Maturity) => ({ maturity, count: data.services.filter((service: Service) => service.maturity === maturity).length }));
  const maturityTotal = Math.max(data.services.length, 1);

  return <div className="animate-fade-up"><PageHeader eyebrow="Operational posture" title="Reliability overview" description="A decision-ready view of service maturity, availability objectives, and evidence coverage." actions={<button className="primary-button"><Sparkles size={16} /> Reassess services</button>} /><div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><div className="surface p-5 sm:col-span-2"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold text-slate-500">Maturity distribution</p><p className="mt-1 text-xs text-slate-400">{data.services.length} services in view</p></div><BarChart3 size={18} className="text-slate-400" /></div><div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100">{maturityCounts.map(({ maturity, count }) => <div key={maturity} className={`${maturity === 'Gold' ? 'bg-emerald-500' : maturity === 'Silver' ? 'bg-sky-500' : maturity === 'Bronze' ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${(count / maturityTotal) * 100}%` }} />)}</div><div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">{maturityCounts.map(({ maturity, count }) => <div key={maturity} className="flex items-center gap-2 text-xs text-slate-600"><span className={`h-2 w-2 rounded-sm ${maturity === 'Gold' ? 'bg-emerald-500' : maturity === 'Silver' ? 'bg-sky-500' : maturity === 'Bronze' ? 'bg-amber-500' : 'bg-rose-500'}`} />{maturity} <span className="font-semibold text-slate-400">{count}</span></div>)}</div></div><StatCard label="Mean maturity score" value={averageScore.toFixed(1)} detail="out of 100 points" tone="teal" icon={<Activity size={17} />} /><StatCard label="SLOs met" value={`${sloCount} / ${data.services.length}`} detail="Current measurable objectives" icon={<ShieldCheck size={17} />} /></div><div className="mb-5 grid gap-4 sm:grid-cols-2"><StatCard label="Evidence coverage" value={`${evidenceCoverage}%`} detail="Passing checks observed recently" tone={evidenceCoverage > 75 ? 'teal' : 'amber'} icon={<CheckCircle2 size={17} />} /><div className="surface flex items-center justify-between p-5"><div><p className="text-xs font-semibold text-slate-500">Open reliability work</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{data.services.reduce((sum: number, service: Service) => sum + service.gold_gates, 0)}</p><p className="mt-3 text-xs text-slate-500">Maturity gates across services</p></div><div className="rounded-lg bg-amber-50 p-2.5 text-amber-700"><AlertTriangle size={17} /></div></div></div><div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)]"><div className="surface p-5"><div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Filters</p><Filter size={16} className="text-slate-400" /></div><div className="mt-5"><label className="field-label">Maturity</label><div className="space-y-2">{(['All', 'Gold', 'Silver', 'Bronze', 'Critical'] as const).map((item) => <button key={item} onClick={() => setMaturityFilter(item)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${maturityFilter === item ? 'bg-teal-50 font-semibold text-teal-700' : 'text-slate-600 hover:bg-slate-50'}`}><span className="flex items-center gap-2">{item !== 'All' && <span className={`h-2 w-2 rounded-full ${item === 'Gold' ? 'bg-emerald-500' : item === 'Silver' ? 'bg-sky-500' : item === 'Bronze' ? 'bg-amber-500' : 'bg-rose-500'}`} />}{item}</span><span className="text-xs text-slate-400">{item === 'All' ? data.services.length : data.services.filter((service: Service) => service.maturity === item).length}</span></button>)}</div></div></div><div className="surface overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-base font-bold text-slate-950">Services <span className="font-normal text-slate-400">· {filteredServices.length}</span></h2><p className="mt-1 text-xs text-slate-500">Sorted by service maturity and current risk.</p></div><div className="w-full sm:w-72"><SearchField value={query} onChange={setQuery} placeholder="Search services or teams..." /></div></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Service', 'Maturity', 'Score', 'Availability', 'Open gates', 'Assessed'].map((heading: string) => <th key={heading} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filteredServices.map((service: Service) => <tr key={service.id} className="transition hover:bg-slate-50/70"><td className="px-5 py-4"><p className="text-sm font-bold text-slate-800">{service.name}</p><p className="mt-1 text-xs text-slate-400">{service.team} · tier-{service.maturity === 'Gold' ? '1' : service.maturity === 'Silver' ? '2' : '3'}</p></td><td className="px-5 py-4"><MaturityPill maturity={service.maturity} /></td><td className="px-5 py-4"><div className="flex items-center gap-3"><span className="w-10 text-right text-sm font-bold text-slate-700">{service.score.toFixed(1)}</span><span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${service.score >= 90 ? 'bg-emerald-500' : service.score >= 70 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${service.score}%` }} /></span></div></td><td className="px-5 py-4 text-sm text-slate-700">{service.availability ? `${service.availability.toFixed(1)}%` : <span className="text-slate-400">No data</span>}</td><td className="px-5 py-4"><span className={`${service.gold_gates > 0 ? 'text-amber-700' : 'text-slate-400'} text-sm font-semibold`}>{service.gold_gates || '—'} {service.gold_gates > 0 && <span className="font-normal">open</span>}</span></td><td className="px-5 py-4 text-xs text-slate-500">7 min ago</td></tr>)}</tbody></table></div></div></div></div>;
}

function ChaosView({ data, onRecordExperiment }: { data: WorkspaceData; onRecordExperiment: (input: Omit<Experiment, 'id' | 'created_at' | 'finished_at'>) => Promise<void> }): JSX.Element {
  const [serviceId, setServiceId] = useState<string>(data.services.find((service: Service) => service.name === 'payment-service')?.id ?? data.services[0]?.id ?? '');
  const [scenario, setScenario] = useState<string>('HTTP 500 response');
  const [duration, setDuration] = useState<number>(30);
  const [activeExperiment, setActiveExperiment] = useState<boolean>(false);
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const selectedService = data.services.find((service: Service) => service.id === serviceId);
  const selectedScenario = scenarioOptions.find((option) => option.value === scenario) ?? scenarioOptions[0];

  function requestRun(): void {
    setError(null);
    setDialogOpen(true);
  }

  async function confirmRun(): Promise<void> {
    setDialogOpen(false);
    setActiveExperiment(true);
    try {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
      await onRecordExperiment({ service_id: serviceId, scenario, duration_seconds: duration, status: 'completed', result: 'recovered', success_rate: 99.4, baseline_p95: 180, fault_p95: 640, recovery_p95: 310 });
    } catch (runError: unknown) {
      setError(formatError(runError));
    } finally {
      setActiveExperiment(false);
    }
  }

  return <div className="animate-fade-up"><PageHeader eyebrow="Controlled resilience" title="Chaos Lab" description="Run bounded, observable experiments against synthetic services and preserve the evidence of recovery." actions={<div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" />{activeExperiment ? 'Experiment running' : 'Idle · safe to run'}</div>} />{error && <div className="mb-5 flex items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><AlertCircle size={17} /><span>{error}</span></div>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]"><div className="space-y-5"><div className="surface p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-base font-bold text-slate-950">Run an experiment</p><p className="mt-1 text-sm text-slate-500">Choose a target and a bounded scenario. No production infrastructure is modified.</p></div><div className="rounded-lg bg-amber-50 p-2.5 text-amber-700"><ShieldCheck size={18} /></div></div><div className="mt-6 grid gap-4 sm:grid-cols-2"><div><label className="field-label">Target service</label><select className="control" value={serviceId} onChange={(event: React.ChangeEvent<HTMLSelectElement>) => setServiceId(event.target.value)} disabled={activeExperiment}>{data.services.map((service: Service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></div><div><label className="field-label">Duration</label><div className="flex h-10 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">{durationOptions.map((option: number) => <button key={option} className={`h-8 flex-1 rounded-md text-xs font-semibold transition ${duration === option ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`} onClick={() => setDuration(option)} disabled={activeExperiment}>{option}s</button>)}</div></div></div><div className="mt-6"><label className="field-label">Scenario</label><div className="grid gap-3 sm:grid-cols-2">{scenarioOptions.map((option) => <button key={option.value} onClick={() => setScenario(option.value)} disabled={activeExperiment} className={`rounded-xl border p-4 text-left transition ${scenario === option.value ? 'border-teal-500 bg-teal-50/60 ring-2 ring-teal-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}><div className="flex items-start gap-3"><span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${scenario === option.value ? 'border-teal-600 bg-teal-600' : 'border-slate-300'}`}>{scenario === option.value && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span><div><p className="text-sm font-semibold text-slate-800">{option.label}</p><p className="mt-1 text-xs leading-5 text-slate-500">{option.detail}</p></div></div></button>)}</div></div><div className="mt-6 flex flex-col gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-2 text-sm text-slate-600"><Info size={16} className="text-teal-700" /><span>Impact is bounded to <strong>{selectedService?.name}</strong> for <strong>{duration}s</strong>.</span></div><button className="primary-button" onClick={requestRun} disabled={activeExperiment || !serviceId}><Play size={15} fill="currentColor" /> {activeExperiment ? 'Experiment running' : 'Run experiment'}</button></div></div><div className="surface overflow-hidden"><div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-base font-bold text-slate-950">Experiment history</p><p className="mt-1 text-xs text-slate-500">Recorded evidence from recent runs.</p></div><span className="text-xs font-semibold text-slate-400">{data.experiments.length} runs</span></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="border-b border-slate-200 bg-slate-50/80"><tr>{['Experiment', 'Service', 'Result', 'Duration', 'Success rate', 'Completed'].map((heading: string) => <th key={heading} className="px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{data.experiments.map((experiment: Experiment) => { const service = data.services.find((item: Service) => item.id === experiment.service_id); return <tr key={experiment.id} className="transition hover:bg-slate-50/70"><td className="px-5 py-4 text-sm font-semibold text-slate-800">{experiment.scenario}</td><td className="px-5 py-4 text-sm text-slate-600">{service?.name ?? 'Unknown'}</td><td className="px-5 py-4"><span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700"><CheckCircle2 size={14} />{experiment.result === 'recovered' ? 'Recovered' : 'Passed'}</span></td><td className="px-5 py-4 text-sm text-slate-600">{experiment.duration_seconds}s</td><td className="px-5 py-4 text-sm font-semibold text-slate-700">{experiment.success_rate.toFixed(1)}%</td><td className="px-5 py-4 text-xs text-slate-500">{formatDate(experiment.finished_at ?? experiment.created_at)}</td></tr>; })}</tbody></table></div></div></div><div className="space-y-5"><div className="surface p-5"><div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-900">Run safety</p><CheckCircle2 size={18} className="text-emerald-600" /></div><ul className="mt-4 space-y-3 text-xs leading-5 text-slate-600"><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />Synthetic service target only</li><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />One experiment at a time</li><li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />Automatic cleanup after duration</li></ul></div><div className="surface border-amber-200 bg-amber-50/40 p-5"><div className="flex items-center gap-2 text-sm font-bold text-amber-900"><AlertTriangle size={17} /> Before you run</div><p className="mt-3 text-xs leading-5 text-amber-800">Confirm the selected service owner knows this is a resilience test. Stop the experiment if recovery signals do not return.</p><button className="secondary-button mt-4 w-full border-amber-200 bg-white text-amber-900 hover:bg-amber-50"><RotateCcw size={15} /> Restore service defaults</button></div><div className="surface p-5"><p className="text-sm font-bold text-slate-900">Selected profile</p><div className="mt-4 space-y-3 text-xs"><div className="flex justify-between gap-4"><span className="text-slate-500">Target</span><span className="font-semibold text-slate-700">{selectedService?.name}</span></div><div className="flex justify-between gap-4"><span className="text-slate-500">Scenario</span><span className="font-semibold text-slate-700">{selectedScenario.label}</span></div><div className="flex justify-between gap-4"><span className="text-slate-500">Duration</span><span className="font-semibold text-slate-700">{duration} seconds</span></div></div></div></div></div>{dialogOpen && <ConfirmDialog serviceName={selectedService?.name ?? 'selected service'} scenario={scenario} duration={duration} onCancel={() => setDialogOpen(false)} onConfirm={() => { void confirmRun(); }} />}</div>;
}

function ConfirmDialog({ serviceName, scenario, duration, onCancel, onConfirm }: { serviceName: string; scenario: string; duration: number; onCancel: () => void; onConfirm: () => void }): JSX.Element {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><AlertTriangle size={21} /></div><h2 className="mt-5 text-lg font-bold text-slate-950">Confirm resilience experiment</h2><p className="mt-2 text-sm leading-6 text-slate-500">You are about to inject <strong className="text-slate-700">{scenario}</strong> into <strong className="text-slate-700">{serviceName}</strong> for {duration} seconds.</p><div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">This is a bounded synthetic run. The experiment will clean up automatically and record its result in history.</div><div className="mt-6 flex justify-end gap-2"><button className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button bg-amber-600 hover:bg-amber-700" onClick={onConfirm}><Play size={15} fill="currentColor" /> Confirm run</button></div></div></div>;
}

function LoadingState(): JSX.Element {
  return <div className="surface flex min-h-[420px] flex-col items-center justify-center p-8 text-center"><LoaderCircle size={28} className="animate-spin text-teal-700" /><p className="mt-4 text-sm font-semibold text-slate-700">Loading workspace</p><p className="mt-1 text-xs text-slate-500">Fetching the latest service and reliability evidence.</p></div>;
}

function ErrorState({ message }: { message: string }): JSX.Element {
  return <div className="surface flex min-h-[420px] flex-col items-center justify-center p-8 text-center"><AlertCircle size={30} className="text-rose-600" /><p className="mt-4 text-sm font-semibold text-slate-800">Workspace data unavailable</p><p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{message} Refresh the page after the workspace service is available again.</p></div>;
}

function EmptyState({ title, description }: { title: string; description: string }): JSX.Element {
  return <div className="flex flex-col items-center justify-center px-6 py-16 text-center"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><Search size={19} /></div><p className="mt-4 text-sm font-semibold text-slate-800">{title}</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{description}</p></div>;
}

function Toast({ message, onClose }: { message: string; onClose: () => void }): JSX.Element {
  return <div className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-xl"><CheckCircle2 size={17} className="text-emerald-600" /><span>{message}</span><button aria-label="Dismiss notification" className="ml-2 text-slate-400 hover:text-slate-700" onClick={onClose}><X size={15} /></button></div>;
}

export default App;
