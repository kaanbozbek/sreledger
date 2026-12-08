import type { ChangeEvent, ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, CircleDot, GitBranch, LayoutDashboard, LoaderCircle, Menu, Play, Search, X } from 'lucide-react';
import type { EnvironmentStatus, Maturity, Status } from '@/types';
import { relative } from '@/format';

export type ViewKey = 'catalog' | 'graph' | 'insights' | 'reliability' | 'chaos' | 'environment';
export interface NavItem { key: ViewKey; label: string; icon: typeof LayoutDashboard; description: string }

const maturityStyles: Record<Maturity, string> = {
  Gold: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Silver: 'bg-sky-50 text-sky-700 ring-sky-200',
  Bronze: 'bg-amber-50 text-amber-700 ring-amber-200',
  Critical: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export const statusStyles: Record<Status, { label: string; classes: string; dot: string }> = {
  PASS: { label: 'Passing', classes: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  FAIL: { label: 'Failing', classes: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
  UNKNOWN: { label: 'No evidence', classes: 'bg-amber-50 text-amber-700 ring-amber-200', dot: 'bg-amber-500' },
  'N/A': { label: 'Not applicable', classes: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
};

export function initials(label: string): string {
  return label.split(/[-\s]/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('');
}

export function Sidebar({ navigation, activeView, isOpen, onNavigate, onClose, status, loadedAt, organization }: { navigation: NavItem[]; activeView: ViewKey; isOpen: boolean; onNavigate: (view: ViewKey) => void; onClose: () => void; status: EnvironmentStatus | null; loadedAt: string | null; organization: string }): JSX.Element {
  const prom = status?.integrations.prometheus;
  const healthy = !!status && status.issues.length === 0 && (!prom?.configured || prom.reachable !== false);
  const summary = !status
    ? 'Connecting to the portal.'
    : status.issues.length
      ? `${status.issues.length} configuration ${status.issues.length === 1 ? 'issue needs' : 'issues need'} attention.`
      : prom?.configured && prom.reachable === false
        ? 'Prometheus is unreachable; telemetry checks have no evidence.'
        : !prom?.configured
          ? 'Prometheus is not connected; telemetry checks have no evidence.'
          : 'Portal, collector and Prometheus are responding.';
  return (
    <>
      {isOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-slate-950/30 lg:hidden" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-slate-800 bg-slate-950 text-slate-300 transition-transform lg:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-20 items-center gap-3 border-b border-slate-800 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-lg shadow-teal-950/30"><GitBranch size={18} /></div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">{organization}</p>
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
          <button className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left hover:border-slate-700" onClick={() => onNavigate('environment')}>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300"><CircleDot size={14} className={healthy ? 'text-emerald-400' : 'text-amber-400'} /> System status</div>
            <p className="mt-2 text-xs leading-5 text-slate-500">{summary}</p>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-600"><span>Last synced</span><span className="text-slate-400">{relative(loadedAt)}</span></div>
          </button>
        </div>
      </aside>
    </>
  );
}

export function Topbar({ organization, page, onMenu, loadedAt, error, mode }: { organization: string; page: { label: string; description: string }; onMenu: () => void; loadedAt: string | null; error: boolean; mode: string | null }): JSX.Element {
  return <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
    <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button aria-label="Open navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={onMenu}><Menu size={19} /></button>
        <div className="hidden h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 sm:flex"><LayoutDashboard size={16} /></div>
        <div className="min-w-0"><div className="flex items-center gap-2 text-xs text-slate-400"><span>{organization}</span><ChevronRight size={13} /><span className="truncate text-slate-600">{page.label}</span></div><p className="hidden truncate text-[11px] text-slate-400 sm:block">{page.description}</p></div>
      </div>
      <div className="flex items-center gap-3">
        {mode && <span className="hidden rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 md:inline">{mode === 'demo' ? 'Demo environment' : 'Read-only environment'}</span>}
        {error
          ? <div className="hidden items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Refresh failed</div>
          : <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live <span className="font-normal text-emerald-600">· {relative(loadedAt)}</span></div>}
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white" title="Signed in as guest">G</div>
      </div>
    </div>
  </header>;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description: string; actions?: ReactNode }): JSX.Element {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div><p className="eyebrow">{eyebrow}</p><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p></div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}

export function StatCard({ label, value, detail, tone = 'slate', icon }: { label: string; value: string; detail: string; tone?: 'slate' | 'teal' | 'amber' | 'rose'; icon: JSX.Element }): JSX.Element {
  const tones = { slate: 'bg-slate-50 text-slate-600', teal: 'bg-teal-50 text-teal-700', amber: 'bg-amber-50 text-amber-700', rose: 'bg-rose-50 text-rose-700' };
  return <div className="surface p-5"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">{value}</p></div><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tones[tone]}`}>{icon}</span></div><p className="mt-3 text-xs text-slate-500">{detail}</p></div>;
}

export function StatusPill({ status }: { status: Status }): JSX.Element {
  const config = statusStyles[status];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${config.classes}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{config.label}</span>;
}

export function MaturityPill({ maturity }: { maturity: Maturity }): JSX.Element {
  return <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-bold ring-1 ring-inset ${maturityStyles[maturity]}`}>{maturity}</span>;
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }): JSX.Element {
  return <label className="relative block"><span className="sr-only">{placeholder}</span><Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" /><input className="control pl-9" value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

export function LoadingState({ label = 'Loading workspace' }: { label?: string }): JSX.Element {
  return <div className="surface flex min-h-[420px] flex-col items-center justify-center p-8 text-center"><LoaderCircle size={28} className="animate-spin text-teal-700" /><p className="mt-4 text-sm font-semibold text-slate-700">{label}</p><p className="mt-1 text-xs text-slate-500">Fetching the latest service and reliability evidence.</p></div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }): JSX.Element {
  return <div className="surface flex min-h-[420px] flex-col items-center justify-center p-8 text-center"><AlertCircle size={30} className="text-rose-600" /><p className="mt-4 text-sm font-semibold text-slate-800">Workspace data unavailable</p><p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{message}</p>{onRetry && <button className="secondary-button mt-4" onClick={onRetry}>Try again</button>}</div>;
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }): JSX.Element {
  return <div role="alert" className="mb-5 flex items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><AlertCircle size={17} className="shrink-0" /><span className="flex-1">{message}</span>{onRetry && <button className="text-xs font-semibold underline" onClick={onRetry}>Retry</button>}</div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }): JSX.Element {
  return <div className="flex flex-col items-center justify-center px-6 py-16 text-center"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><Search size={19} /></div><p className="mt-4 text-sm font-semibold text-slate-800">{title}</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{description}</p>{action && <div className="mt-4">{action}</div>}</div>;
}

export function Toast({ message, tone = 'ok', onClose }: { message: string; tone?: 'ok' | 'error'; onClose: () => void }): JSX.Element {
  return <div role="status" className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-xl ${tone === 'ok' ? 'border-emerald-200' : 'border-rose-200'}`}>{tone === 'ok' ? <CheckCircle2 size={17} className="text-emerald-600" /> : <AlertCircle size={17} className="text-rose-600" />}<span>{message}</span><button aria-label="Dismiss notification" className="ml-2 text-slate-400 hover:text-slate-700" onClick={onClose}><X size={15} /></button></div>;
}

export function ConfirmDialog({ title, body, confirmLabel, onCancel, onConfirm, danger }: { title: string; body: ReactNode; confirmLabel: string; onCancel: () => void; onConfirm: () => void; danger?: boolean }): JSX.Element {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"><div className={`flex h-11 w-11 items-center justify-center rounded-xl ${danger ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}><AlertTriangle size={21} /></div><h2 className="mt-5 text-lg font-bold text-slate-950">{title}</h2><div className="mt-2 text-sm leading-6 text-slate-500">{body}</div><div className="mt-6 flex justify-end gap-2"><button className="secondary-button" onClick={onCancel}>Cancel</button><button className={`primary-button ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'}`} onClick={onConfirm}>{danger ? null : <Play size={15} fill="currentColor" />} {confirmLabel}</button></div></div></div>;
}
