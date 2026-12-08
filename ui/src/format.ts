export function relative(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '—';
  const t = Date.parse(value);
  if (Number.isNaN(t)) return '—';
  const seconds = Math.round((now - t) / 1000);
  if (seconds < 0) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

export function exact(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

/** Availability as a percentage that never rounds up to a false 100%. */
export function percent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return '—';
  const factor = 10 ** digits;
  return `${(Math.floor(value * 100 * factor) / factor).toFixed(digits)}%`;
}

export function entityName(ref: string | null | undefined): string {
  if (!ref) return '—';
  return ref.split('/').pop() ?? ref;
}
