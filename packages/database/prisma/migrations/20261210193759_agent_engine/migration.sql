-- CreateEnum
CREATE TYPE "AgentAutonomyLevel" AS ENUM ('COPILOT', 'SUPERVISED', 'BOUNDED');

-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('QUEUED', 'PLANNING', 'RUNNING', 'WAITING_FOR_APPROVAL', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AgentTaskStatus" AS ENUM ('PENDING', 'RUNNING', 'WAITING_FOR_APPROVAL', 'COMPLETED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AgentToolCallStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AgentApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "requestedByMembershipId" UUID NOT NULL,
    "idempotencyKey" VARCHAR(180) NOT NULL,
    "objective" TEXT NOT NULL,
    "autonomyLevel" "AgentAutonomyLevel" NOT NULL DEFAULT 'SUPERVISED',
    "status" "AgentRunStatus" NOT NULL DEFAULT 'QUEUED',
    "plan" JSONB,
    "result" JSONB,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_tasks" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "agentRunId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "agentName" VARCHAR(100) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT NOT NULL,
    "toolName" VARCHAR(120) NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "status" "AgentTaskStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "agent_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_tool_calls" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "agentRunId" UUID NOT NULL,
    "agentTaskId" UUID NOT NULL,
    "idempotencyKey" VARCHAR(180) NOT NULL,
    "toolName" VARCHAR(120) NOT NULL,
    "status" "AgentToolCallStatus" NOT NULL DEFAULT 'RUNNING',
    "input" JSONB NOT NULL,
    "output" JSONB,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_tool_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_approval_requests" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "agentRunId" UUID NOT NULL,
    "status" "AgentApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "actionSummary" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "reviewedByMembershipId" UUID,
    "decisionReason" TEXT,
    "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "agent_approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_runs_institutionId_status_createdAt_idx" ON "agent_runs"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_runs_institutionId_id_key" ON "agent_runs"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_runs_institutionId_idempotencyKey_key" ON "agent_runs"("institutionId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "agent_tasks_institutionId_status_createdAt_idx" ON "agent_tasks"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tasks_institutionId_agentRunId_sequence_key" ON "agent_tasks"("institutionId", "agentRunId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tasks_institutionId_agentRunId_id_key" ON "agent_tasks"("institutionId", "agentRunId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tasks_institutionId_id_key" ON "agent_tasks"("institutionId", "id");

-- CreateIndex
CREATE INDEX "agent_tool_calls_institutionId_agentRunId_createdAt_idx" ON "agent_tool_calls"("institutionId", "agentRunId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tool_calls_institutionId_idempotencyKey_key" ON "agent_tool_calls"("institutionId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tool_calls_institutionId_id_key" ON "agent_tool_calls"("institutionId", "id");

-- CreateIndex
CREATE INDEX "agent_approval_requests_institutionId_status_requestedAt_idx" ON "agent_approval_requests"("institutionId", "status", "requestedAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_approval_requests_institutionId_agentRunId_key" ON "agent_approval_requests"("institutionId", "agentRunId");

-- CreateIndex
CREATE UNIQUE INDEX "agent_approval_requests_institutionId_id_key" ON "agent_approval_requests"("institutionId", "id");

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_institutionId_requestedByMembershipId_fkey" FOREIGN KEY ("institutionId", "requestedByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_tasks" ADD CONSTRAINT "agent_tasks_institutionId_agentRunId_fkey" FOREIGN KEY ("institutionId", "agentRunId") REFERENCES "agent_runs"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_tool_calls" ADD CONSTRAINT "agent_tool_calls_institutionId_agentRunId_fkey" FOREIGN KEY ("institutionId", "agentRunId") REFERENCES "agent_runs"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_tool_calls" ADD CONSTRAINT "agent_tool_calls_institutionId_agentRunId_agentTaskId_fkey" FOREIGN KEY ("institutionId", "agentRunId", "agentTaskId") REFERENCES "agent_tasks"("institutionId", "agentRunId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_approval_requests" ADD CONSTRAINT "agent_approval_requests_institutionId_agentRunId_fkey" FOREIGN KEY ("institutionId", "agentRunId") REFERENCES "agent_runs"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_approval_requests" ADD CONSTRAINT "agent_approval_requests_institutionId_reviewedByMembership_fkey" FOREIGN KEY ("institutionId", "reviewedByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
