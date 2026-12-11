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

/**
 * Build BullMQ/ioredis connection options from REDIS_URL or local host settings.
 * Supports authenticated redis:// and TLS rediss:// URLs used by managed providers.
 */
export function createRedisConnectionOptions(
  env: Record<string, string | undefined> = process.env,
) {
  const rawUrl = env.REDIS_URL?.trim();
  if (rawUrl) {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL.');
    }
    if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
      throw new Error('REDIS_URL must use redis:// or rediss://.');
    }
    const databasePath = url.pathname.replace(/^\/+/, '');
    if (databasePath && !/^\d+$/.test(databasePath)) {
      throw new Error('REDIS_URL database path must be a non-negative integer.');
    }
    return {
      host: url.hostname,
      port: url.port ? Number(url.port) : 6379,
      ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
      ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
      ...(databasePath ? { db: Number(databasePath) } : {}),
      ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
      maxRetriesPerRequest: null as null,
    };
  }

  return {
    host: env.REDIS_HOST || 'localhost',
    port: Number(env.REDIS_PORT || 6379),
    ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
    maxRetriesPerRequest: null as null,
  };
}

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
