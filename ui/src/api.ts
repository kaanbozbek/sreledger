/**
 * Client for the SRE Ledger portal API (Backstage backend). In Docker the UI is served by
 * nginx, which proxies /api to the portal; in development Vite does the same.
 * The local demo uses Backstage guest sign-in. Shared deployments must replace it with a
 * real identity provider (see docs/SECURITY.md in the platform repository).
 */
import type { ChaosState, Draft, DraftTest, Entity, EnvironmentStatus, ManageInfo, SaveResult, ServiceAssessment } from '@/types';

let token: string | null = null;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function signIn(): Promise<string> {
  const r = await fetch('/api/auth/guest/refresh', { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  if (!r.ok) throw new ApiError(r.status, `Sign-in failed (${r.status})`);
  const body = await r.json();
  return body.backstageIdentity.token as string;
}

async function request<T>(path: string, body?: unknown, method?: string, retry = true): Promise<T> {
  token ??= await signIn();
  const r = await fetch(`/api/${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 401 && retry) {
    token = null;
    return request<T>(path, body, method, false);
  }
  const text = await r.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text.slice(0, 200) };
  }
  if (!r.ok) {
    const message = data as { error?: string | { message?: string }; detail?: unknown } | null;
    const detail = typeof message?.error === 'string'
      ? message.error
      : message?.error?.message ?? (typeof message?.detail === 'string' ? message.detail : Array.isArray(message?.detail) ? 'Some form values are invalid' : undefined);
    throw new ApiError(r.status, detail || `${path} answered ${r.status}`);
  }
  return data as T;
}

const managed = (name: string) => `reliability/manage/services/${encodeURIComponent(name)}`;

export const api = {
  overview: () => request<ServiceAssessment[]>('reliability/overview'),
  refresh: () => request<unknown>('reliability/refresh', {}),
  status: () => request<EnvironmentStatus>('reliability/status'),
  entities: () => request<Entity[]>('catalog/entities?filter=kind=component&filter=kind=group&filter=kind=system&filter=kind=resource'),
  chaos: () => request<ChaosState>('reliability/chaos'),
  run: (service: string, scenario: string, seconds: number) => request<{ id: string }>('reliability/run', { service, scenario, seconds }),
  stop: () => request<{ restored: string[] }>('reliability/stop', {}),
  reset: () => request<unknown>('reliability/reset', {}),
  manage: () => request<ManageInfo>('reliability/manage'),
  testDraft: (draft: Draft) => request<DraftTest>('reliability/manage/test', draft),
  getDraft: (name: string) => request<Draft>(managed(name)),
  saveDraft: (draft: Draft, create: boolean) => request<SaveResult>(`${managed(draft.name)}?create=${create}`, draft, 'PUT'),
  deleteService: (name: string) => request<{ removed: string }>(managed(name), undefined, 'DELETE'),
};
