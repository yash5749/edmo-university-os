/** Shared contracts used across the EDMO University OS workspaces. */

export type AutonomyLevel = 'copilot' | 'supervised' | 'bounded';

export type AgentRunStatus =
  | 'queued'
  | 'running'
  | 'waiting_for_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
}

export interface InstitutionContext {
  institutionId: string;
  institutionName: string;
  admissionCycleId?: string;
}

export interface AgentTaskSummary {
  id: string;
  agentName: string;
  taskName: string;
  status: AgentRunStatus;
  createdAt: string;
}
