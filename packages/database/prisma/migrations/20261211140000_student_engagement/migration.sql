-- Milestone 5: student engagement and knowledge retrieval

CREATE TYPE "KnowledgeSourceType" AS ENUM ('ADMISSIONS', 'PROGRAMME', 'FINANCIAL_AID', 'CAMPUS_LIFE', 'INTERNATIONAL', 'FAQ', 'POLICY', 'OTHER');
CREATE TYPE "KnowledgeSourceStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "StudentConversationStatus" AS ENUM ('ACTIVE', 'ESCALATED', 'CLOSED');
CREATE TYPE "StudentMessageRole" AS ENUM ('STUDENT', 'ASSISTANT', 'SYSTEM');
CREATE TYPE "StudentInquiryStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED');
CREATE TYPE "CounselorEscalationStatus" AS ENUM ('QUEUED', 'CLAIMED', 'RESOLVED', 'CANCELLED');
CREATE TYPE "CounselorEscalationPriority" AS ENUM ('NORMAL', 'HIGH');

CREATE TABLE "knowledge_sources" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "createdByMembershipId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "sourceType" "KnowledgeSourceType" NOT NULL,
  "sourceUrl" VARCHAR(1000),
  "contentHash" VARCHAR(64) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" "KnowledgeSourceStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "knowledge_sources_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "knowledge_sources_institutionId_id_key" ON "knowledge_sources"("institutionId", "id");
CREATE UNIQUE INDEX "knowledge_sources_institutionId_contentHash_key" ON "knowledge_sources"("institutionId", "contentHash");
CREATE INDEX "knowledge_sources_institutionId_status_updatedAt_idx" ON "knowledge_sources"("institutionId", "status", "updatedAt");

CREATE TABLE "knowledge_chunks" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "knowledgeSourceId" UUID NOT NULL,
  "chunkIndex" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "tokenCount" INTEGER NOT NULL,
  "embedding" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "knowledge_chunks_institutionId_id_key" ON "knowledge_chunks"("institutionId", "id");
CREATE UNIQUE INDEX "knowledge_chunks_institutionId_knowledgeSourceId_chunkIndex_key" ON "knowledge_chunks"("institutionId", "knowledgeSourceId", "chunkIndex");
CREATE INDEX "knowledge_chunks_institutionId_knowledgeSourceId_idx" ON "knowledge_chunks"("institutionId", "knowledgeSourceId");

CREATE TABLE "student_conversations" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "sessionTokenHash" VARCHAR(64) NOT NULL,
  "status" "StudentConversationStatus" NOT NULL DEFAULT 'ACTIVE',
  "counselorRequested" BOOLEAN NOT NULL DEFAULT false,
  "messageCount" INTEGER NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastMessageAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_conversations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "student_conversations_institutionId_id_key" ON "student_conversations"("institutionId", "id");
CREATE INDEX "student_conversations_institutionId_status_lastMessageAt_idx" ON "student_conversations"("institutionId", "status", "lastMessageAt");

CREATE TABLE "student_messages" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "conversationId" UUID NOT NULL,
  "role" "StudentMessageRole" NOT NULL,
  "content" TEXT NOT NULL,
  "citations" JSONB,
  "provider" VARCHAR(60),
  "model" VARCHAR(120),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_messages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "student_messages_institutionId_id_key" ON "student_messages"("institutionId", "id");
CREATE INDEX "student_messages_institutionId_conversationId_createdAt_idx" ON "student_messages"("institutionId", "conversationId", "createdAt");

CREATE TABLE "student_inquiries" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "conversationId" UUID NOT NULL,
  "prospectId" UUID NOT NULL,
  "fullName" VARCHAR(200) NOT NULL,
  "email" VARCHAR(320) NOT NULL,
  "emailNormalized" VARCHAR(320) NOT NULL,
  "phone" VARCHAR(40),
  "programmeCode" VARCHAR(40),
  "question" TEXT NOT NULL,
  "status" "StudentInquiryStatus" NOT NULL DEFAULT 'NEW',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "student_inquiries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "student_inquiries_institutionId_id_key" ON "student_inquiries"("institutionId", "id");
CREATE UNIQUE INDEX "student_inquiries_institutionId_conversationId_key" ON "student_inquiries"("institutionId", "conversationId");
CREATE INDEX "student_inquiries_institutionId_emailNormalized_createdAt_idx" ON "student_inquiries"("institutionId", "emailNormalized", "createdAt");
CREATE INDEX "student_inquiries_institutionId_status_createdAt_idx" ON "student_inquiries"("institutionId", "status", "createdAt");

CREATE TABLE "counselor_escalations" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "inquiryId" UUID NOT NULL,
  "assignedMembershipId" UUID,
  "status" "CounselorEscalationStatus" NOT NULL DEFAULT 'QUEUED',
  "priority" "CounselorEscalationPriority" NOT NULL DEFAULT 'NORMAL',
  "reason" TEXT NOT NULL,
  "claimedAt" TIMESTAMPTZ(6),
  "resolvedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "counselor_escalations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "counselor_escalations_institutionId_id_key" ON "counselor_escalations"("institutionId", "id");
CREATE UNIQUE INDEX "counselor_escalations_institutionId_inquiryId_key" ON "counselor_escalations"("institutionId", "inquiryId");
CREATE INDEX "counselor_escalations_institutionId_status_priority_createdAt_idx" ON "counselor_escalations"("institutionId", "status", "priority", "createdAt");
CREATE INDEX "counselor_escalations_institutionId_assignedMembershipId_status_idx" ON "counselor_escalations"("institutionId", "assignedMembershipId", "status");

ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_institutionId_fkey"
  FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_institutionId_createdByMembershipId_fkey"
  FOREIGN KEY ("institutionId", "createdByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_institutionId_knowledgeSourceId_fkey"
  FOREIGN KEY ("institutionId", "knowledgeSourceId") REFERENCES "knowledge_sources"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_conversations" ADD CONSTRAINT "student_conversations_institutionId_fkey"
  FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_messages" ADD CONSTRAINT "student_messages_institutionId_conversationId_fkey"
  FOREIGN KEY ("institutionId", "conversationId") REFERENCES "student_conversations"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_inquiries" ADD CONSTRAINT "student_inquiries_institutionId_fkey"
  FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_inquiries" ADD CONSTRAINT "student_inquiries_institutionId_conversationId_fkey"
  FOREIGN KEY ("institutionId", "conversationId") REFERENCES "student_conversations"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_inquiries" ADD CONSTRAINT "student_inquiries_institutionId_prospectId_fkey"
  FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "counselor_escalations" ADD CONSTRAINT "counselor_escalations_institutionId_fkey"
  FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "counselor_escalations" ADD CONSTRAINT "counselor_escalations_institutionId_inquiryId_fkey"
  FOREIGN KEY ("institutionId", "inquiryId") REFERENCES "student_inquiries"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "counselor_escalations" ADD CONSTRAINT "counselor_escalations_institutionId_assignedMembershipId_fkey"
  FOREIGN KEY ("institutionId", "assignedMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Track vector provenance to prevent comparing incompatible embedding spaces.
ALTER TABLE "knowledge_chunks"
  ADD COLUMN "embeddingProvider" VARCHAR(60) NOT NULL DEFAULT 'mock',
  ADD COLUMN "embeddingModel" VARCHAR(120) NOT NULL DEFAULT 'edmo-hash-embedding-256';
