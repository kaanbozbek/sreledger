import type { Entity, EnvironmentStatus, ManageInfo, ServiceAssessment } from '@/types';

/** Everything the views read, loaded from the portal API. */
export interface Workspace {
  services: ServiceAssessment[];
  entities: Entity[];
  status: EnvironmentStatus | null;
  manage: ManageInfo | null;
}

export const go = (hash: string): void => {
  window.location.hash = hash;
};

export const serviceHref = (name: string): string => `#/reliability/${encodeURIComponent(name)}`;

export function sloMet(s: ServiceAssessment): boolean | null {
  if (s.availability === null || s.target === null) return null;
  return s.availability >= s.target;
}

export const maturityDot: Record<string, string> = {
  Gold: 'bg-emerald-500',
  Silver: 'bg-sky-500',
  Bronze: 'bg-amber-500',
  Critical: 'bg-rose-500',
};
