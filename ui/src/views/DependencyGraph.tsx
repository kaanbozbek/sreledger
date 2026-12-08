import { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Filter, Info, RotateCcw } from 'lucide-react';
import { entityName } from '@/format';
import { EmptyState, MaturityPill, PageHeader, initials } from '@/components';
import { serviceHref, type Workspace } from '@/workspace';

const NODE_W = 176;
const NODE_H = 76;
const GAP_X = 96;
const GAP_Y = 28;
const PAD = 32;

interface Node { name: string; kind: string; owner: string }

/** Dependency map built from spec.dependsOn in the catalog. Edges point from a service to what it depends on. */
export function GraphView({ data }: { data: Workspace }): JSX.Element {
  const [direction, setDirection] = useState<'lr' | 'tb'>('lr');
  const [focus, setFocus] = useState('');
  const [depth, setDepth] = useState(0);
  const [showDeps, setShowDeps] = useState(true);
  const [showDependents, setShowDependents] = useState(true);
  const [simplified, setSimplified] = useState(false);

  const { nodes, edges } = useMemo(() => {
    const map = new Map<string, Node>();
    for (const e of data.entities) {
      if (e.kind === 'Component' || e.kind === 'Resource') map.set(e.metadata.name, { name: e.metadata.name, kind: e.kind, owner: entityName(e.spec?.owner) });
    }
    for (const s of data.services) if (!map.has(s.name)) map.set(s.name, { name: s.name, kind: 'Component', owner: entityName(s.owner) });
    const list: Array<[string, string]> = [];
    for (const e of data.entities) {
      for (const ref of e.spec?.dependsOn ?? []) {
        const target = entityName(ref);
        if (!map.has(target)) map.set(target, { name: target, kind: ref.split(':')[0] === 'resource' ? 'Resource' : 'Component', owner: '—' });
        if (map.has(e.metadata.name)) list.push([e.metadata.name, target]);
      }
    }
    return { nodes: map, edges: list };
  }, [data.entities, data.services]);

  const visible = useMemo(() => {
    if (!focus || !nodes.has(focus)) return new Set(nodes.keys());
    const seen = new Set([focus]);
    let frontier = [focus];
    for (let level = 0; frontier.length && (depth === 0 || level < depth); level++) {
      const next: string[] = [];
      for (const n of frontier) {
        for (const [from, to] of edges) {
          if (showDeps && from === n && !seen.has(to)) { seen.add(to); next.push(to); }
          if (showDependents && to === n && !seen.has(from)) { seen.add(from); next.push(from); }
        }
      }
      frontier = next;
    }
    return seen;
  }, [focus, depth, showDeps, showDependents, nodes, edges]);

  const shown = useMemo(() => edges.filter(([a, b]) => visible.has(a) && visible.has(b)), [edges, visible]);
  const layout = useMemo(() => {
    const layer = new Map<string, number>([...visible].map((n) => [n, 0]));
    for (let i = 0; i < visible.size; i++) {
      let changed = false;
      for (const [from, to] of shown) {
        const want = (layer.get(from) ?? 0) + 1;
        if ((layer.get(to) ?? 0) < want && want < visible.size) { layer.set(to, want); changed = true; }
      }
      if (!changed) break;
    }
    const columns = new Map<number, string[]>();
    for (const n of [...visible].sort()) {
      const l = layer.get(n) ?? 0;
      columns.set(l, [...(columns.get(l) ?? []), n]);
    }
    const pos = new Map<string, { x: number; y: number }>();
    let maxRow = 0;
    const order = [...columns.keys()].sort((a, b) => a - b);
    order.forEach((l, li) => {
      const names = columns.get(l) ?? [];
      maxRow = Math.max(maxRow, names.length);
      names.forEach((n, i) => {
        const main = PAD + li * ((direction === 'lr' ? NODE_W : NODE_H) + GAP_X);
        const cross = PAD + i * ((direction === 'lr' ? NODE_H : NODE_W) + GAP_Y);
        pos.set(n, direction === 'lr' ? { x: main, y: cross } : { x: cross, y: main });
      });
    });
    const layers = order.length;
    const along = PAD * 2 + layers * (direction === 'lr' ? NODE_W : NODE_H) + Math.max(layers - 1, 0) * GAP_X;
    const across = PAD * 2 + maxRow * (direction === 'lr' ? NODE_H : NODE_W) + Math.max(maxRow - 1, 0) * GAP_Y;
    return { pos, width: direction === 'lr' ? along : across, height: direction === 'lr' ? across : along };
  }, [visible, shown, direction]);

  const byName = new Map(data.services.map((s) => [s.name, s]));
  const reset = () => { setDirection('lr'); setFocus(''); setDepth(0); setShowDeps(true); setShowDependents(true); setSimplified(false); };
  const anchor = (n: string, out: boolean) => {
    const p = layout.pos.get(n) ?? { x: 0, y: 0 };
    if (direction === 'lr') return { x: p.x + (out ? NODE_W : 0), y: p.y + NODE_H / 2 };
    return { x: p.x + NODE_W / 2, y: p.y + (out ? NODE_H : 0) };
  };

  return <div className="animate-fade-up">
    <PageHeader eyebrow="Dependency intelligence" title="Catalog Graph" description="Trace how services connect, using the dependsOn relations declared in the catalog." actions={<button className="secondary-button" onClick={reset}><RotateCcw size={16} /> Reset view</button>} />
    <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
      <div className="surface h-fit p-5">
        <div className="flex items-center justify-between"><div><p className="text-sm font-bold text-slate-900">Graph controls</p><p className="mt-1 text-xs text-slate-500">Keep the view readable.</p></div><Filter size={17} className="text-teal-600" /></div>
        <div className="mt-6 space-y-5">
          <div><label className="field-label" htmlFor="g-focus">Focus on</label><select id="g-focus" className="control" value={focus} onChange={(e: ChangeEvent<HTMLSelectElement>) => setFocus(e.target.value)}><option value="">All services</option>{[...nodes.keys()].sort().map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label className="field-label" htmlFor="g-depth">Max depth</label><select id="g-depth" className="control" value={depth} disabled={!focus} onChange={(e: ChangeEvent<HTMLSelectElement>) => setDepth(Number(e.target.value))}><option value={0}>All dependencies</option><option value={1}>1 level</option><option value={2}>2 levels</option><option value={3}>3 levels</option></select></div>
          <div><label className="field-label" htmlFor="g-dir">Direction</label><select id="g-dir" className="control" value={direction} onChange={(e: ChangeEvent<HTMLSelectElement>) => setDirection(e.target.value as 'lr' | 'tb')}><option value="lr">Left to right</option><option value="tb">Top to bottom</option></select></div>
          <div><p className="field-label">Relationship types</p><div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={showDeps} disabled={!focus} onChange={(e) => setShowDeps(e.target.checked)} className="h-4 w-4 accent-teal-700" />Depends on</label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={showDependents} disabled={!focus} onChange={(e) => setShowDependents(e.target.checked)} className="h-4 w-4 accent-teal-700" />Dependency of</label>
          </div></div>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700"><span id="g-simple">Simplify labels</span><button role="switch" aria-labelledby="g-simple" aria-checked={simplified} onClick={() => setSimplified((v) => !v)} className={`relative h-6 w-11 rounded-full transition ${simplified ? 'bg-teal-700' : 'bg-slate-300'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${simplified ? 'left-6' : 'left-1'}`} /></button></div>
        </div>
        <div className="mt-8 rounded-lg bg-teal-50 p-3 text-xs leading-5 text-teal-800"><Info size={14} className="mb-1" /><strong>Reading the graph</strong><p className="mt-1 text-teal-700">Arrows point from a service to what it depends on. Select a node to open its assessment. Depth and relationship filters apply when a service is in focus.</p></div>
      </div>
      <div className="surface min-h-[620px] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-sm font-bold text-slate-900">Service dependency map</p><p className="mt-1 text-xs text-slate-500">{visible.size} of {nodes.size} entities · {shown.length} relationships · {direction === 'lr' ? 'left to right' : 'top to bottom'}</p></div>
          <div className="flex items-center gap-2 text-xs text-slate-500"><span className="h-2 w-2 rounded-full bg-teal-500" /> Service <span className="ml-2 h-2 w-2 rounded-full bg-slate-400" /> Resource <span className="ml-2 h-2 w-2 rounded-full bg-rose-500" /> Open gate</div>
        </div>
        {nodes.size === 0 ? <EmptyState title="No catalog entities" description="Components and resources appear here once the catalog has loaded them." /> :
          <div className="relative h-[560px] overflow-auto bg-[radial-gradient(#d8e3e6_1px,transparent_1px)] [background-size:24px_24px]">
            <div className="relative" style={{ width: layout.width, height: layout.height }}>
              <svg className="absolute inset-0" width={layout.width} height={layout.height} aria-hidden>
                <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#14b8a6" /></marker></defs>
                {shown.map(([from, to]) => {
                  const a = anchor(from, true);
                  const b = anchor(to, false);
                  const mid = direction === 'lr' ? `C ${(a.x + b.x) / 2} ${a.y}, ${(a.x + b.x) / 2} ${b.y},` : `C ${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2},`;
                  return <path key={`${from}-${to}`} d={`M ${a.x} ${a.y} ${mid} ${b.x} ${b.y}`} fill="none" stroke="#5eead4" strokeWidth={1.5} strokeDasharray="5 4" markerEnd="url(#arrow)" />;
                })}
              </svg>
              {[...visible].map((n) => {
                const node = nodes.get(n);
                const p = layout.pos.get(n);
                if (!node || !p) return null;
                const s = byName.get(n);
                const open = !!s && s.gateFailures.length > 0;
                const card = <>
                  <div className="flex items-start justify-between gap-2"><div className={`flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold ${node.kind === 'Resource' ? 'bg-slate-100 text-slate-600' : 'bg-teal-50 text-teal-700'}`}>{initials(n)}</div>{s && !simplified && <MaturityPill maturity={s.maturity} />}</div>
                  <p className="mt-2 truncate text-xs font-bold text-slate-800">{n}</p>
                  {!simplified && <p className="mt-0.5 truncate text-[11px] text-slate-500">{node.kind === 'Resource' ? 'Resource' : node.owner}</p>}
                </>;
                const cls = `absolute rounded-xl border bg-white p-3 text-left shadow-lg shadow-slate-200/60 ${open ? 'border-rose-300' : n === focus ? 'border-teal-500 ring-2 ring-teal-100' : 'border-slate-200'}`;
                const style = { left: p.x, top: p.y, width: NODE_W, height: NODE_H };
                return s
                  ? <a key={n} href={serviceHref(n)} className={`${cls} hover:border-teal-400`} style={style}>{card}</a>
                  : <div key={n} className={cls} style={style}>{card}</div>;
              })}
            </div>
          </div>}
      </div>
    </div>
  </div>;
}
