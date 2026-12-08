export type Status = 'PASS' | 'FAIL' | 'UNKNOWN' | 'N/A';
export type Maturity = 'Gold' | 'Silver' | 'Bronze' | 'Critical';

export interface Check {
  id: string;
  name: string;
  category: string;
  weight: number;
  status: Status;
  evidence: string | null;
  source: string | null;
  reason: string | null;
  evaluated: string | null;
  description: string;
  remediation: string;
}

export interface Capability {
  id: string;
  label: string;
  checks: string[];
  status: 'measured' | 'partial' | 'unavailable' | 'not-configured' | 'not-in-profile';
  reason: string | null;
  measured?: number;
}

export interface HistoryPoint {
  at: string;
  score: number | string;
  revision?: string;
}

export interface ServiceAssessment {
  name: string;
  owner: string | null;
  criticality: string | null;
  dependency: string | null;
  availability: number | null;
  budget: number | null;
  target: number | null;
  window: string;
  timestamp: string;
  score: number;
  coverage: number;
  categories: Record<string, number>;
  maturity: Maturity;
  gateFailures: string[];
  gates: string[];
  profile: { id: string; version: string; bands: { gold: number; silver: number; bronze: number }; maxAgeSeconds: number };
  capabilities: Capability[] | null;
  links: { dashboard?: string };
  checks: Check[];
  history: HistoryPoint[];
}

export interface ConfigIssue {
  file: string;
  field: string;
  value: unknown;
  message: string;
}

export interface EnvironmentStatus {
  environment: string;
  mode: 'demo' | 'own';
  file: string;
  readOnly: boolean;
  integrations: {
    prometheus: { configured: boolean; reachable: boolean | null; url: string | null };
    grafana: { configured: boolean; url: string | null };
    chaos: { enabled: boolean };
  };
  network: { allow: string[] };
  profiles: Array<{ id: string; version: string; description?: string; checks: number; gates: string[]; bands: Record<string, number>; file: string }>;
  services: Array<{ name: string; profile: string; file: string; window: string; target: number | null; inCatalog?: boolean }>;
  issues: ConfigIssue[];
}

export interface Entity {
  kind: string;
  metadata: { name: string; namespace?: string; title?: string; description?: string; tags?: string[] };
  spec?: { type?: string; lifecycle?: string; owner?: string; system?: string; dependsOn?: string[] };
  relations?: Array<{ type: string; targetRef: string }>;
}

export interface ScenarioInfo {
  name: string;
  hypothesis: string;
  steady_state: string;
  success_criteria: string;
  abort_conditions: string;
  cleanup: string;
  duration_seconds: { default: number; minimum: number; maximum: number };
}

export interface Phase {
  p95_ms: number | null;
  requests: number;
  availability: number | null;
  aborted: boolean;
  seconds: number;
}

export interface Experiment {
  id: string;
  service: string;
  scenario: string;
  status: string;
  started: string;
  ended: string;
  duration: number;
  hypothesis: string;
  before?: Phase;
  during?: Phase;
  after?: Phase;
  error?: string;
}

export interface ChaosState {
  enabled: boolean;
  error?: string;
  active: { id: string; service: string; scenario: string } | null;
  scenarios: Record<string, ScenarioInfo>;
  experiments: Record<string, Experiment[]>;
}

export interface Draft {
  name: string;
  description: string;
  owner: string;
  newTeam: boolean;
  system: string;
  lifecycle: 'production' | 'experimental' | 'deprecated';
  dependsOn: string[];
  criticality: string;
  profile: string;
  endpoints: { health: string; ready: string; metrics: string; openapi: string };
  prometheus: { selector: string; requests: string; errors: string; latencyP95: string };
  sloAvailability: number | null;
  sloWindow: string;
  timeoutMs: number | null;
  rtoSeconds: number | null;
  rpo: string;
  runbookUrl: string;
  runbookText: string;
  dashboard: string;
  approveHosts: string[];
  /** Set by the collector: identity lives in the packaged catalog, only reliability.yaml is written. */
  identityExternal?: boolean;
}

export interface Choice { name: string; title: string }

export interface ManageInfo {
  enabled: boolean;
  reason: string | null;
  mode: 'demo' | 'own';
  profiles: Array<{ id: string; version: string; description?: string }>;
  allow: string[];
  prometheus: boolean;
  editable: string[];
  /** Lab services that can be switched from lab evidence to Prometheus measurement. */
  convertible?: string[];
  /** Lab services already switched; removing one restores its lab evidence. */
  converted?: string[];
  teams: Choice[];
  systems: Choice[];
  components: Choice[];
  resources: Choice[];
}

export interface HostReview { field: string; rule: string; status: 'needs-approval' | 'blocked'; reason: string }

export interface DraftTest {
  issues: ConfigIssue[];
  hosts: HostReview[];
  result: Partial<ServiceAssessment> | null;
}

export interface SaveResult { saved: boolean; issues: ConfigIssue[] }
