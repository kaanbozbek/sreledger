import type { WorkspaceData } from '@/types';

export const fallbackWorkspaceData: WorkspaceData = {
  services: [
    { id: '1', name: 'authentication-service', slug: 'authentication-service', team: 'identity-platform', owner: 'Identity Platform', type: 'service', lifecycle: 'production', description: 'Handles customer identity, token issuance, and session lifecycle.', maturity: 'Gold', score: 100, availability: 100, budget_used: 0, gold_gates: 0, slo_target: 99.95, slo_met: true, created_at: '', updated_at: '' },
    { id: '2', name: 'customer-service', slug: 'customer-service', team: 'customer-platform', owner: 'Customer Platform', type: 'service', lifecycle: 'production', description: 'Provides customer profile and account relationship data.', maturity: 'Bronze', score: 52, availability: 100, budget_used: null, gold_gates: 5, slo_target: 99.9, slo_met: true, created_at: '', updated_at: '' },
    { id: '3', name: 'legacy-integration-service', slug: 'legacy-integration-service', team: 'integration-platform', owner: 'Integration Platform', type: 'service', lifecycle: 'production', description: 'Bridges legacy banking workflows with the modern platform.', maturity: 'Critical', score: 13, availability: null, budget_used: null, gold_gates: 7, slo_target: 99.9, slo_met: false, created_at: '', updated_at: '' },
    { id: '4', name: 'notification-service', slug: 'notification-service', team: 'communication-platform', owner: 'Communication Platform', type: 'service', lifecycle: 'production', description: 'Delivers transactional notifications across customer channels.', maturity: 'Bronze', score: 72, availability: 100, budget_used: 0, gold_gates: 2, slo_target: 99.9, slo_met: true, created_at: '', updated_at: '' },
    { id: '5', name: 'order-service', slug: 'order-service', team: 'transaction-platform', owner: 'Transaction Platform', type: 'service', lifecycle: 'production', description: 'Orchestrates order state and downstream fulfillment events.', maturity: 'Silver', score: 91, availability: 99.4, budget_used: 20.4, gold_gates: 2, slo_target: 99.9, slo_met: true, created_at: '', updated_at: '' },
    { id: '6', name: 'payment-service', slug: 'payment-service', team: 'payment-platform', owner: 'Payment Platform', type: 'service', lifecycle: 'production', description: 'Authorizes and settles payments for the digital banking platform.', maturity: 'Gold', score: 100, availability: 100, budget_used: 0, gold_gates: 0, slo_target: 99.95, slo_met: true, created_at: '', updated_at: '' },
  ],
  checks: [
    { id: 'c1', service_id: '6', name: 'Prometheus endpoint', category: 'Observability', status: 'passing', evidence: 'GET /metrics returns a Prometheus exposition.', detail: 'Metrics include business latency and request volume.', last_observed: '', created_at: '' },
    { id: 'c2', service_id: '5', name: 'Prometheus endpoint', category: 'Observability', status: 'passing', evidence: 'GET /metrics returns a Prometheus exposition.', detail: 'Metrics include business latency and request volume.', last_observed: '', created_at: '' },
    { id: 'c3', service_id: '1', name: 'Prometheus endpoint', category: 'Observability', status: 'passing', evidence: 'GET /metrics returns a Prometheus exposition.', detail: 'Metrics include business latency and request volume.', last_observed: '', created_at: '' },
    { id: 'c4', service_id: '4', name: 'Prometheus endpoint', category: 'Observability', status: 'passing', evidence: 'GET /metrics returns a Prometheus exposition.', detail: 'Metrics include business latency and request volume.', last_observed: '', created_at: '' },
    { id: 'c5', service_id: '2', name: 'Healthy scrape target', category: 'Observability', status: 'warning', evidence: 'Scrape target is reachable but has incomplete labels.', detail: 'Add ownership and environment labels to improve evidence coverage.', last_observed: '', created_at: '' },
    { id: 'c6', service_id: '3', name: 'Error fraction', category: 'Performance', status: 'failing', evidence: 'No current error budget evidence was observed.', detail: 'Legacy integration has no active availability signal.', last_observed: '', created_at: '' },
    { id: 'c7', service_id: '3', name: 'Structured request logs', category: 'Observability', status: 'warning', evidence: 'Logs do not include a stable correlation identifier.', detail: 'Add a request id to improve incident investigation.', last_observed: '', created_at: '' },
    { id: 'c8', service_id: '5', name: 'Request rate', category: 'Performance', status: 'passing', evidence: 'Request volume is within the expected range.', detail: 'No elevated traffic pattern detected.', last_observed: '', created_at: '' },
  ],
  relations: [
    { id: 'r1', source_service_id: '5', target_service_id: '6', relation_type: 'consumes', created_at: '' },
    { id: 'r2', source_service_id: '5', target_service_id: '2', relation_type: 'consumes', created_at: '' },
    { id: 'r3', source_service_id: '6', target_service_id: '1', relation_type: 'consumes', created_at: '' },
    { id: 'r4', source_service_id: '4', target_service_id: '2', relation_type: 'consumes', created_at: '' },
    { id: 'r5', source_service_id: '3', target_service_id: '5', relation_type: 'provides', created_at: '' },
  ],
  experiments: [
    { id: 'e1', service_id: '6', scenario: 'HTTP 500 response', duration_seconds: 30, status: 'completed', result: 'recovered', success_rate: 99.2, baseline_p95: 180, fault_p95: 640, recovery_p95: 310, created_at: '', finished_at: '' },
    { id: 'e2', service_id: '5', scenario: 'Dependency latency', duration_seconds: 12, status: 'completed', result: 'recovered', success_rate: 99.6, baseline_p95: 120, fault_p95: 410, recovery_p95: 205, created_at: '', finished_at: '' },
    { id: 'e3', service_id: '4', scenario: 'Increased traffic', duration_seconds: 60, status: 'completed', result: 'passed', success_rate: 99.9, baseline_p95: 130, fault_p95: 220, recovery_p95: 145, created_at: '', finished_at: '' },
  ],
};

export function hasWorkspaceData(data: WorkspaceData): boolean {
  return data.services.length > 0 && data.checks.length > 0;
}
