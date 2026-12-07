export type ViewKey = 'catalog' | 'graph' | 'insights' | 'reliability' | 'chaos';

export type Maturity = 'Gold' | 'Silver' | 'Bronze' | 'Critical';
export type CheckStatus = 'passing' | 'warning' | 'failing';

export interface Service {
  id: string;
  name: string;
  slug: string;
  team: string;
  owner: string;
  type: string;
  lifecycle: string;
  description: string;
  maturity: Maturity;
  score: number;
  availability: number | null;
  budget_used: number | null;
  gold_gates: number;
  slo_target: number;
  slo_met: boolean;
  created_at: string;
  updated_at: string;
}

export interface TechnicalCheck {
  id: string;
  service_id: string;
  name: string;
  category: string;
  status: CheckStatus;
  evidence: string;
  detail: string;
  last_observed: string;
  created_at: string;
}

export interface ServiceRelation {
  id: string;
  source_service_id: string;
  target_service_id: string;
  relation_type: string;
  created_at: string;
}

export interface Experiment {
  id: string;
  service_id: string;
  scenario: string;
  duration_seconds: number;
  status: 'completed' | 'running' | 'stopped';
  result: 'passed' | 'recovered' | 'failed';
  success_rate: number;
  baseline_p95: number;
  fault_p95: number;
  recovery_p95: number;
  created_at: string;
  finished_at: string | null;
}

export interface WorkspaceData {
  services: Service[];
  checks: TechnicalCheck[];
  relations: ServiceRelation[];
  experiments: Experiment[];
}
