/** Shared contracts used by the EDMO API and background workers. */

export type AutonomyLevel = 'copilot' | 'supervised' | 'bounded';
export type AgentRunStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'waiting_for_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';
export type AgentTaskStatus =
  | 'pending'
  | 'running'
  | 'waiting_for_approval'
  | 'completed'
  | 'failed'
  | 'skipped';
export type AgentApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export const AGENT_RUN_QUEUE_NAME = 'edmo-agent-runs';

export interface AgentQueueJob {
  action: 'start' | 'resume';
  runId: string;
  institutionId: string;
  decision?: {
    approved: boolean;
    reason?: string;
    reviewerMembershipId: string;
  };
}

export type AgentWorkflowType = 'MARKETING_RESEARCH' | 'ADMISSIONS_REVIEW';

export interface CreateAgentRunInput {
  objective: string;
  workflowType?: AgentWorkflowType;
  autonomyLevel?: 'SUPERVISED';
}

export interface ReviewAgentApprovalInput {
  decision: 'APPROVE' | 'REJECT';
  reason?: string;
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

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
}

export const ENROLLMENT_REMINDER_QUEUE_NAME = 'edmo-enrollment-reminders';
