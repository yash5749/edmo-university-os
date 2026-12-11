-- Add explicit workflow ownership to supervised agent runs.
CREATE TYPE "AgentWorkflowType" AS ENUM ('MARKETING_RESEARCH', 'ADMISSIONS_REVIEW');

ALTER TABLE "agent_runs"
ADD COLUMN "workflowType" "AgentWorkflowType" NOT NULL DEFAULT 'MARKETING_RESEARCH';
