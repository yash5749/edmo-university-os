-- Milestone 4: marketing operations

ALTER TABLE "prospects"
  ADD COLUMN "interestedProgramCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "campaign_audience_members"
  ADD COLUMN "suppressionReason" TEXT,
  ADD COLUMN "consentCheckedAt" TIMESTAMPTZ(6);

CREATE TABLE "campaign_approvals" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "requestedByMembershipId" UUID NOT NULL,
  "reviewedByMembershipId" UUID,
  "status" "AgentApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "decisionReason" TEXT,
  "payload" JSONB,
  "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "campaign_approvals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "campaign_approvals_institutionId_id_key"
  ON "campaign_approvals"("institutionId", "id");
CREATE INDEX "campaign_approvals_institutionId_campaignId_requestedAt_idx"
  ON "campaign_approvals"("institutionId", "campaignId", "requestedAt");
CREATE INDEX "campaign_approvals_institutionId_status_requestedAt_idx"
  ON "campaign_approvals"("institutionId", "status", "requestedAt");

ALTER TABLE "campaign_approvals"
  ADD CONSTRAINT "campaign_approvals_institutionId_campaignId_fkey"
  FOREIGN KEY ("institutionId", "campaignId")
  REFERENCES "campaigns"("institutionId", "id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_approvals"
  ADD CONSTRAINT "campaign_approvals_institutionId_requestedByMembershipId_fkey"
  FOREIGN KEY ("institutionId", "requestedByMembershipId")
  REFERENCES "institution_memberships"("institutionId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "campaign_approvals"
  ADD CONSTRAINT "campaign_approvals_institutionId_reviewedByMembershipId_fkey"
  FOREIGN KEY ("institutionId", "reviewedByMembershipId")
  REFERENCES "institution_memberships"("institutionId", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
