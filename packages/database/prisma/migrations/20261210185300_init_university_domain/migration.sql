-- CreateEnum
CREATE TYPE "InstitutionStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('PLATFORM_ADMIN', 'INSTITUTION_ADMIN', 'MARKETING_MANAGER', 'ADMISSIONS_OFFICER', 'ADMISSIONS_REVIEWER', 'ENROLLMENT_MANAGER', 'COUNSELOR');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ProgramStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "DegreeLevel" AS ENUM ('CERTIFICATE', 'ASSOCIATE', 'BACHELOR', 'MASTER', 'DOCTORATE', 'OTHER');

-- CreateEnum
CREATE TYPE "AdmissionTerm" AS ENUM ('FALL', 'SPRING', 'SUMMER', 'WINTER', 'ROLLING');

-- CreateEnum
CREATE TYPE "AdmissionCycleStatus" AS ENUM ('PLANNING', 'OPEN', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "OfferingStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RequirementType" AS ENUM ('HIGH_SCHOOL_TRANSCRIPT', 'COLLEGE_TRANSCRIPT', 'TEST_SCORE', 'PERSONAL_STATEMENT', 'RECOMMENDATION', 'RESUME', 'ENGLISH_PROFICIENCY', 'PORTFOLIO', 'OTHER');

-- CreateEnum
CREATE TYPE "ProspectStage" AS ENUM ('NEW', 'INQUIRY', 'ENGAGED', 'APPLICANT', 'ADMITTED', 'DEPOSITED', 'ENROLLED', 'CLOSED');

-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('WEBSITE', 'ORGANIC_SEARCH', 'PAID_SEARCH', 'SOCIAL_MEDIA', 'REFERRAL', 'EVENT', 'HIGH_SCHOOL_COUNSELOR', 'EDUCATION_AGENT', 'COMMON_APP', 'IMPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "ConsentChannel" AS ENUM ('EMAIL', 'SMS', 'PHONE', 'DIRECT_MAIL');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('MARKETING', 'ADMISSIONS_UPDATES', 'EVENT_UPDATES', 'ENROLLMENT_UPDATES');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('GRANTED', 'DENIED', 'REVOKED');

-- CreateEnum
CREATE TYPE "InteractionChannel" AS ENUM ('EMAIL', 'SMS', 'PHONE', 'WEB_CHAT', 'EVENT', 'IN_PERSON', 'OTHER');

-- CreateEnum
CREATE TYPE "InteractionDirection" AS ENUM ('INBOUND', 'OUTBOUND', 'INTERNAL');

-- CreateEnum
CREATE TYPE "CampaignType" AS ENUM ('PROGRAM_AWARENESS', 'LEAD_NURTURE', 'EVENT_PROMOTION', 'APPLICATION_CONVERSION', 'YIELD', 'OTHER');

-- CreateEnum
CREATE TYPE "CampaignChannel" AS ENUM ('EMAIL', 'SMS', 'SOCIAL', 'SEARCH', 'DIRECT_MAIL', 'EVENT', 'MULTI_CHANNEL');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'PLANNED', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AudienceMemberStatus" AS ENUM ('SELECTED', 'SUPPRESSED', 'CONTACTED', 'FAILED');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('DRAFT', 'APPROVED', 'SCHEDULED', 'SENT', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CampaignEventType" AS ENUM ('SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'UNSUBSCRIBED', 'CONVERTED', 'FAILED');

-- CreateEnum
CREATE TYPE "ApplicationSource" AS ENUM ('UNIVERSITY_PORTAL', 'COMMON_APP', 'TRANSFER_PORTAL', 'MANUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'AWAITING_DOCUMENTS', 'READY_FOR_REVIEW', 'UNDER_REVIEW', 'DECISION_PENDING', 'ACCEPTED', 'REJECTED', 'WAITLISTED', 'DEFERRED', 'WITHDRAWN', 'ENROLLED');

-- CreateEnum
CREATE TYPE "ChecklistStatus" AS ENUM ('MISSING', 'RECEIVED', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'WAIVED');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('HIGH_SCHOOL_TRANSCRIPT', 'COLLEGE_TRANSCRIPT', 'TEST_SCORE', 'PERSONAL_STATEMENT', 'RECOMMENDATION', 'RESUME', 'ENGLISH_PROFICIENCY', 'PORTFOLIO', 'IDENTITY', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADED', 'PROCESSING', 'EXTRACTED', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('QUEUED', 'IN_PROGRESS', 'COMPLETED', 'RETURNED');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('ACCEPTED', 'REJECTED', 'WAITLISTED', 'DEFERRED');

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('OFFERED', 'OFFER_ACCEPTED', 'DEPOSIT_PENDING', 'DEPOSIT_PAID', 'ENROLLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EnrollmentTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'WAIVED');

-- CreateTable
CREATE TABLE "institutions" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "countryCode" VARCHAR(2) NOT NULL DEFAULT 'US',
    "timezone" VARCHAR(80) NOT NULL DEFAULT 'America/Chicago',
    "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "InstitutionStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "emailNormalized" VARCHAR(320) NOT NULL,
    "displayName" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "institution_memberships" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "joinedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "institution_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_programs" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "degreeLevel" "DegreeLevel" NOT NULL,
    "department" VARCHAR(160),
    "description" TEXT,
    "status" "ProgramStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "academic_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_cycles" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "year" INTEGER NOT NULL,
    "term" "AdmissionTerm" NOT NULL,
    "applicationOpensAt" TIMESTAMPTZ(6),
    "applicationClosesAt" TIMESTAMPTZ(6),
    "classesBeginAt" TIMESTAMPTZ(6),
    "status" "AdmissionCycleStatus" NOT NULL DEFAULT 'PLANNING',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admission_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "program_offerings" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "programId" UUID NOT NULL,
    "admissionCycleId" UUID NOT NULL,
    "applicationOpensAt" TIMESTAMPTZ(6),
    "applicationDeadlineAt" TIMESTAMPTZ(6),
    "applicationFee" DECIMAL(12,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "OfferingStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "program_offerings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "program_requirements" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "programOfferingId" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "requirementType" "RequirementType" NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "program_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prospects" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "firstName" VARCHAR(100) NOT NULL,
    "lastName" VARCHAR(100) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "emailNormalized" VARCHAR(320) NOT NULL,
    "phone" VARCHAR(40),
    "countryCode" VARCHAR(2),
    "stateProvince" VARCHAR(100),
    "city" VARCHAR(100),
    "source" "LeadSource" NOT NULL DEFAULT 'OTHER',
    "sourceDetail" VARCHAR(240),
    "stage" "ProspectStage" NOT NULL DEFAULT 'NEW',
    "ownerMembershipId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "prospects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "prospectId" UUID NOT NULL,
    "channel" "ConsentChannel" NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "status" "ConsentStatus" NOT NULL,
    "source" VARCHAR(80) NOT NULL,
    "noticeVersion" VARCHAR(80),
    "eventKey" VARCHAR(160) NOT NULL,
    "evidenceRef" VARCHAR(500),
    "capturedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interactions" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "prospectId" UUID NOT NULL,
    "eventKey" VARCHAR(180) NOT NULL,
    "channel" "InteractionChannel" NOT NULL,
    "direction" "InteractionDirection" NOT NULL,
    "subject" VARCHAR(240),
    "summary" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audience_segments" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "definition" JSONB NOT NULL,
    "createdByMembershipId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "audience_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "objective" TEXT NOT NULL,
    "campaignType" "CampaignType" NOT NULL,
    "primaryChannel" "CampaignChannel" NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "audienceSegmentId" UUID NOT NULL,
    "budgetAmount" DECIMAL(12,2),
    "budgetCurrency" VARCHAR(3),
    "startsAt" TIMESTAMPTZ(6),
    "endsAt" TIMESTAMPTZ(6),
    "createdByMembershipId" UUID NOT NULL,
    "approvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_audience_members" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "prospectId" UUID NOT NULL,
    "status" "AudienceMemberStatus" NOT NULL DEFAULT 'SELECTED',
    "selectedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactedAt" TIMESTAMPTZ(6),

    CONSTRAINT "campaign_audience_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_messages" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "variantCode" VARCHAR(40) NOT NULL,
    "channel" "CampaignChannel" NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'DRAFT',
    "subject" VARCHAR(240),
    "bodyText" TEXT,
    "bodyHtml" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "campaign_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_events" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "prospectId" UUID NOT NULL,
    "eventKey" VARCHAR(180) NOT NULL,
    "eventType" "CampaignEventType" NOT NULL,
    "channel" "CampaignChannel",
    "metadata" JSONB,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationNumber" VARCHAR(60) NOT NULL,
    "prospectId" UUID NOT NULL,
    "programOfferingId" UUID NOT NULL,
    "source" "ApplicationSource" NOT NULL DEFAULT 'UNIVERSITY_PORTAL',
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_checklist_items" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "requirementCode" VARCHAR(60) NOT NULL,
    "requirementName" VARCHAR(180) NOT NULL,
    "requirementType" "RequirementType" NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "status" "ChecklistStatus" NOT NULL DEFAULT 'MISSING',
    "receivedDocumentId" UUID,
    "verifiedAt" TIMESTAMPTZ(6),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "application_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_documents" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "documentType" "DocumentType" NOT NULL,
    "originalFileName" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(160) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "storageProvider" VARCHAR(40) NOT NULL,
    "storageKey" VARCHAR(500) NOT NULL,
    "checksumSha256" VARCHAR(64),
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "application_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_extractions" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationDocumentId" UUID NOT NULL,
    "extractionVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "ExtractionStatus" NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "confidence" DECIMAL(5,4),
    "extractedData" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_reviews" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "roundNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "ReviewStatus" NOT NULL DEFAULT 'QUEUED',
    "assignedToMembershipId" UUID,
    "reviewerSummary" TEXT,
    "reviewerNotes" TEXT,
    "assignedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "application_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_decisions" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 1,
    "decision" "DecisionType" NOT NULL,
    "rationale" TEXT,
    "decisionReference" VARCHAR(120) NOT NULL,
    "decidedByMembershipId" UUID NOT NULL,
    "decidedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'OFFERED',
    "depositAmount" DECIMAL(12,2),
    "depositCurrency" VARCHAR(3),
    "depositDueAt" TIMESTAMPTZ(6),
    "depositPaidAt" TIMESTAMPTZ(6),
    "enrolledAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollment_tasks" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "status" "EnrollmentTaskStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "enrollment_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "institutions_slug_key" ON "institutions"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_emailNormalized_key" ON "users"("emailNormalized");

-- CreateIndex
CREATE INDEX "institution_memberships_institutionId_role_status_idx" ON "institution_memberships"("institutionId", "role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "institution_memberships_institutionId_userId_key" ON "institution_memberships"("institutionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "institution_memberships_institutionId_id_key" ON "institution_memberships"("institutionId", "id");

-- CreateIndex
CREATE INDEX "academic_programs_institutionId_status_idx" ON "academic_programs"("institutionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "academic_programs_institutionId_code_key" ON "academic_programs"("institutionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "academic_programs_institutionId_id_key" ON "academic_programs"("institutionId", "id");

-- CreateIndex
CREATE INDEX "admission_cycles_institutionId_status_idx" ON "admission_cycles"("institutionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "admission_cycles_institutionId_year_term_key" ON "admission_cycles"("institutionId", "year", "term");

-- CreateIndex
CREATE UNIQUE INDEX "admission_cycles_institutionId_id_key" ON "admission_cycles"("institutionId", "id");

-- CreateIndex
CREATE INDEX "program_offerings_institutionId_admissionCycleId_status_idx" ON "program_offerings"("institutionId", "admissionCycleId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "program_offerings_institutionId_programId_admissionCycleId_key" ON "program_offerings"("institutionId", "programId", "admissionCycleId");

-- CreateIndex
CREATE UNIQUE INDEX "program_offerings_institutionId_id_key" ON "program_offerings"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "program_requirements_institutionId_programOfferingId_code_key" ON "program_requirements"("institutionId", "programOfferingId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "program_requirements_institutionId_id_key" ON "program_requirements"("institutionId", "id");

-- CreateIndex
CREATE INDEX "prospects_institutionId_stage_createdAt_idx" ON "prospects"("institutionId", "stage", "createdAt");

-- CreateIndex
CREATE INDEX "prospects_institutionId_source_createdAt_idx" ON "prospects"("institutionId", "source", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "prospects_institutionId_emailNormalized_key" ON "prospects"("institutionId", "emailNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "prospects_institutionId_id_key" ON "prospects"("institutionId", "id");

-- CreateIndex
CREATE INDEX "consent_records_institutionId_prospectId_channel_purpose_ca_idx" ON "consent_records"("institutionId", "prospectId", "channel", "purpose", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "consent_records_institutionId_eventKey_key" ON "consent_records"("institutionId", "eventKey");

-- CreateIndex
CREATE INDEX "interactions_institutionId_prospectId_occurredAt_idx" ON "interactions"("institutionId", "prospectId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "interactions_institutionId_eventKey_key" ON "interactions"("institutionId", "eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "audience_segments_institutionId_code_key" ON "audience_segments"("institutionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "audience_segments_institutionId_id_key" ON "audience_segments"("institutionId", "id");

-- CreateIndex
CREATE INDEX "campaigns_institutionId_status_startsAt_idx" ON "campaigns"("institutionId", "status", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_institutionId_code_key" ON "campaigns"("institutionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_institutionId_id_key" ON "campaigns"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_audience_members_institutionId_campaignId_prospect_key" ON "campaign_audience_members"("institutionId", "campaignId", "prospectId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_audience_members_institutionId_id_key" ON "campaign_audience_members"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_messages_institutionId_campaignId_variantCode_key" ON "campaign_messages"("institutionId", "campaignId", "variantCode");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_messages_institutionId_id_key" ON "campaign_messages"("institutionId", "id");

-- CreateIndex
CREATE INDEX "campaign_events_institutionId_campaignId_eventType_occurred_idx" ON "campaign_events"("institutionId", "campaignId", "eventType", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_events_institutionId_eventKey_key" ON "campaign_events"("institutionId", "eventKey");

-- CreateIndex
CREATE INDEX "applications_institutionId_status_createdAt_idx" ON "applications"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "applications_institutionId_applicationNumber_key" ON "applications"("institutionId", "applicationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "applications_institutionId_prospectId_programOfferingId_att_key" ON "applications"("institutionId", "prospectId", "programOfferingId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "applications_institutionId_id_key" ON "applications"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "application_checklist_items_institutionId_applicationId_req_key" ON "application_checklist_items"("institutionId", "applicationId", "requirementCode");

-- CreateIndex
CREATE UNIQUE INDEX "application_checklist_items_institutionId_id_key" ON "application_checklist_items"("institutionId", "id");

-- CreateIndex
CREATE INDEX "application_documents_institutionId_applicationId_status_idx" ON "application_documents"("institutionId", "applicationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "application_documents_institutionId_storageKey_key" ON "application_documents"("institutionId", "storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "application_documents_institutionId_id_key" ON "application_documents"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "document_extractions_institutionId_applicationDocumentId_ex_key" ON "document_extractions"("institutionId", "applicationDocumentId", "extractionVersion");

-- CreateIndex
CREATE INDEX "application_reviews_institutionId_status_createdAt_idx" ON "application_reviews"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "application_reviews_institutionId_applicationId_roundNumber_key" ON "application_reviews"("institutionId", "applicationId", "roundNumber");

-- CreateIndex
CREATE UNIQUE INDEX "application_reviews_institutionId_id_key" ON "application_reviews"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "application_decisions_institutionId_applicationId_sequence_key" ON "application_decisions"("institutionId", "applicationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "application_decisions_institutionId_decisionReference_key" ON "application_decisions"("institutionId", "decisionReference");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_institutionId_applicationId_key" ON "enrollments"("institutionId", "applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_institutionId_id_key" ON "enrollments"("institutionId", "id");

-- CreateIndex
CREATE INDEX "enrollment_tasks_institutionId_status_dueAt_idx" ON "enrollment_tasks"("institutionId", "status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "enrollment_tasks_institutionId_enrollmentId_code_key" ON "enrollment_tasks"("institutionId", "enrollmentId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "enrollment_tasks_institutionId_id_key" ON "enrollment_tasks"("institutionId", "id");

-- AddForeignKey
ALTER TABLE "institution_memberships" ADD CONSTRAINT "institution_memberships_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "institution_memberships" ADD CONSTRAINT "institution_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_programs" ADD CONSTRAINT "academic_programs_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admission_cycles" ADD CONSTRAINT "admission_cycles_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_offerings" ADD CONSTRAINT "program_offerings_institutionId_programId_fkey" FOREIGN KEY ("institutionId", "programId") REFERENCES "academic_programs"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_offerings" ADD CONSTRAINT "program_offerings_institutionId_admissionCycleId_fkey" FOREIGN KEY ("institutionId", "admissionCycleId") REFERENCES "admission_cycles"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_requirements" ADD CONSTRAINT "program_requirements_institutionId_programOfferingId_fkey" FOREIGN KEY ("institutionId", "programOfferingId") REFERENCES "program_offerings"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospects" ADD CONSTRAINT "prospects_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospects" ADD CONSTRAINT "prospects_institutionId_ownerMembershipId_fkey" FOREIGN KEY ("institutionId", "ownerMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_institutionId_prospectId_fkey" FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_institutionId_prospectId_fkey" FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audience_segments" ADD CONSTRAINT "audience_segments_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audience_segments" ADD CONSTRAINT "audience_segments_institutionId_createdByMembershipId_fkey" FOREIGN KEY ("institutionId", "createdByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_institutionId_audienceSegmentId_fkey" FOREIGN KEY ("institutionId", "audienceSegmentId") REFERENCES "audience_segments"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_institutionId_createdByMembershipId_fkey" FOREIGN KEY ("institutionId", "createdByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_audience_members" ADD CONSTRAINT "campaign_audience_members_institutionId_campaignId_fkey" FOREIGN KEY ("institutionId", "campaignId") REFERENCES "campaigns"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_audience_members" ADD CONSTRAINT "campaign_audience_members_institutionId_prospectId_fkey" FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_messages" ADD CONSTRAINT "campaign_messages_institutionId_campaignId_fkey" FOREIGN KEY ("institutionId", "campaignId") REFERENCES "campaigns"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_institutionId_campaignId_fkey" FOREIGN KEY ("institutionId", "campaignId") REFERENCES "campaigns"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_institutionId_prospectId_fkey" FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_institutionId_prospectId_fkey" FOREIGN KEY ("institutionId", "prospectId") REFERENCES "prospects"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_institutionId_programOfferingId_fkey" FOREIGN KEY ("institutionId", "programOfferingId") REFERENCES "program_offerings"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_checklist_items" ADD CONSTRAINT "application_checklist_items_institutionId_applicationId_fkey" FOREIGN KEY ("institutionId", "applicationId") REFERENCES "applications"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_institutionId_applicationId_fkey" FOREIGN KEY ("institutionId", "applicationId") REFERENCES "applications"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_institutionId_applicationDocumentId_fkey" FOREIGN KEY ("institutionId", "applicationDocumentId") REFERENCES "application_documents"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_reviews" ADD CONSTRAINT "application_reviews_institutionId_applicationId_fkey" FOREIGN KEY ("institutionId", "applicationId") REFERENCES "applications"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_decisions" ADD CONSTRAINT "application_decisions_institutionId_applicationId_fkey" FOREIGN KEY ("institutionId", "applicationId") REFERENCES "applications"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_decisions" ADD CONSTRAINT "application_decisions_institutionId_decidedByMembershipId_fkey" FOREIGN KEY ("institutionId", "decidedByMembershipId") REFERENCES "institution_memberships"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_institutionId_applicationId_fkey" FOREIGN KEY ("institutionId", "applicationId") REFERENCES "applications"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_tasks" ADD CONSTRAINT "enrollment_tasks_institutionId_enrollmentId_fkey" FOREIGN KEY ("institutionId", "enrollmentId") REFERENCES "enrollments"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
