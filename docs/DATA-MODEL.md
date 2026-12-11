# Data Model and Domain Relationships

**Persistence:** PostgreSQL 17  
**ORM:** Prisma 7.10  
**Schema:** packages/database/prisma/schema.prisma  
**Status date:** 12 December 2026

## 1. Modeling principles

1. **Institution is the tenant boundary.** Tenant-owned records carry institutionId. Queries are institution-scoped in services, and compound relationships prevent cross-institution references at the database layer.
2. **User identity is global; role is contextual.** A User can have InstitutionMembership records in one or more institutions. Membership carries the institution-specific role and status.
3. **Academic catalog and intake are separate.** AcademicProgram is the enduring programme; AdmissionCycle represents an intake; ProgramOffering joins the two and stores cycle-specific settings.
4. **Prospect and application are separate.** A Prospect is a recruitment contact; an Application is a submission for one programme offering.
5. **Application requirements are snapshotted.** ApplicationChecklistItem preserves the requirement state applicable when the application was created.
6. **Consent and decisions are historical records.** ConsentRecord, CampaignEvent and ApplicationDecision preserve evidence and outcomes rather than overwriting the whole history.
7. **Admissions and enrollment are separate.** ApplicationReview and ApplicationDecision model admissions workflow; Enrollment and yield tasks model post-admission follow-through.
8. **Document bytes are private.** PostgreSQL stores metadata and opaque storage keys; file bytes live in a private storage adapter.
9. **Amounts and confidence use Decimal.** Monetary and confidence fields avoid floating-point storage.

## 2. High-level entity relationship diagram

This diagram shows the main domain relationships. It is an explanatory view, not a replacement for the Prisma schema's field types, composite keys, optionality and delete policies.

~~~mermaid
erDiagram
  INSTITUTION ||--o{ INSTITUTION_MEMBERSHIP : has
  USER ||--o{ INSTITUTION_MEMBERSHIP : joins
  USER ||--o{ AUTH_SESSION : authenticates
  INSTITUTION ||--o{ AUDIT_LOG : records

  INSTITUTION ||--o{ ACADEMIC_PROGRAM : owns
  INSTITUTION ||--o{ ADMISSION_CYCLE : defines
  ACADEMIC_PROGRAM ||--o{ PROGRAM_OFFERING : offered_as
  ADMISSION_CYCLE ||--o{ PROGRAM_OFFERING : runs_in
  PROGRAM_OFFERING ||--o{ PROGRAM_REQUIREMENT : requires

  INSTITUTION ||--o{ PROSPECT : tracks
  PROSPECT ||--o{ CONSENT_RECORD : has
  PROSPECT ||--o{ INTERACTION : records
  INSTITUTION ||--o{ AUDIENCE_SEGMENT : defines
  AUDIENCE_SEGMENT ||--o{ CAMPAIGN : targets
  CAMPAIGN ||--o{ CAMPAIGN_APPROVAL : requires
  CAMPAIGN ||--o{ CAMPAIGN_AUDIENCE_MEMBER : resolves
  PROSPECT ||--o{ CAMPAIGN_AUDIENCE_MEMBER : selected
  CAMPAIGN ||--o{ CAMPAIGN_MESSAGE : drafts
  CAMPAIGN ||--o{ CAMPAIGN_EVENT : records
  PROSPECT ||--o{ CAMPAIGN_EVENT : engages

  PROSPECT ||--o{ APPLICATION : submits
  PROGRAM_OFFERING ||--o{ APPLICATION : receives
  APPLICATION ||--o{ APPLICATION_CHECKLIST_ITEM : snapshots
  APPLICATION ||--o{ APPLICATION_DOCUMENT : contains
  APPLICATION_DOCUMENT ||--o{ DOCUMENT_EXTRACTION : extracts
  APPLICATION ||--o{ APPLICATION_REVIEW : reviews
  APPLICATION ||--o{ APPLICATION_DECISION : decides
  APPLICATION ||--o| ENROLLMENT : may_create
  ENROLLMENT ||--o{ ENROLLMENT_TASK : tracks
  ENROLLMENT_TASK ||--o{ ENROLLMENT_REMINDER : triggers

  INSTITUTION ||--o{ KNOWLEDGE_SOURCE : owns
  KNOWLEDGE_SOURCE ||--o{ KNOWLEDGE_CHUNK : chunks
  INSTITUTION ||--o{ STUDENT_CONVERSATION : hosts
  STUDENT_CONVERSATION ||--o{ STUDENT_MESSAGE : contains
  STUDENT_CONVERSATION ||--o{ STUDENT_INQUIRY : may_create
  PROSPECT ||--o{ STUDENT_INQUIRY : linked_to
  STUDENT_INQUIRY ||--o{ COUNSELOR_ESCALATION : escalates

  INSTITUTION ||--o{ AGENT_RUN : scopes
  AGENT_RUN ||--o{ AGENT_TASK : plans
  AGENT_RUN ||--o{ AGENT_TOOL_CALL : audits
  AGENT_RUN ||--o{ AGENT_APPROVAL_REQUEST : pauses_for
~~~

## 3. Entity groups

### 3.1 Identity, membership and audit

| Model | Purpose |
|---|---|
| Institution | Tenant record and institution-level configuration |
| User | Global staff identity and password hash |
| InstitutionMembership | User's role and active status within an institution |
| AuthSession | Hashed opaque session token, expiry and revocation state |
| AuditLog | Staff route/request metadata, actor, institution and outcome |

### 3.2 Academic catalog

| Model | Purpose |
|---|---|
| AcademicProgram | Programme catalog entry |
| AdmissionCycle | Intake and date window |
| ProgramOffering | Programme offered in a specific cycle, including fee/deadline/status |
| ProgramRequirement | Requirement definition for an offering |

### 3.3 Prospect and marketing

| Model | Purpose |
|---|---|
| Prospect | Institution-owned recruitment contact |
| ConsentRecord | Channel/purpose consent state, source, notice/evidence reference and event key |
| Interaction | Recorded prospect interaction |
| AudienceSegment | Validated segment definition |
| Campaign | Campaign objective, type, channel, segment and status |
| CampaignApproval | Requester, reviewer and approval outcome |
| CampaignAudienceMember | Selected/suppressed audience snapshot and consent check state |
| CampaignMessage | Campaign email content variant |
| CampaignEvent | Synthetic delivery/engagement/conversion event |

### 3.4 Student engagement

| Model | Purpose |
|---|---|
| KnowledgeSource | Institution-owned approved content source and provenance |
| KnowledgeChunk | Chunk text and embedding/provenance data |
| StudentConversation | Anonymous student session and conversation state |
| StudentMessage | Student/assistant message history |
| StudentInquiry | Explicit student request for follow-up |
| CounselorEscalation | Staff queue state, priority and assignment |

### 3.5 Admissions and enrollment

| Model | Purpose |
|---|---|
| Application | Prospect's submission for a programme offering |
| ApplicationChecklistItem | Requirement snapshot and human verification/waiver state |
| ApplicationDocument | Private document metadata, checksum and storage key |
| DocumentExtraction | Versioned advisory extraction result, model, confidence and flags |
| ApplicationReview | Reviewer assignment, briefing, notes and completion state |
| ApplicationDecision | Staff-attributed admission outcome, rationale and decision reference |
| Enrollment | Post-admission enrollment state, offer and deposit metadata |
| EnrollmentTask | Required/optional yield tasks and completion/waiver attribution |
| EnrollmentReminder | In-app due/overdue reminder and acknowledgement/dismissal state |

### 3.6 Agent execution

| Model | Purpose |
|---|---|
| AgentRun | Objective, requester, `workflowType` (MARKETING_RESEARCH or ADMISSIONS_REVIEW), `autonomyLevel` (currently SUPERVISED only), idempotency key, plan/result JSON, lifecycle state and timestamps |
| AgentTask | Ordered tool-backed task, registered tool name, JSON input/output, approval requirement, execution state and error/timing metadata |
| AgentToolCall | Audited tool input/output, RUNNING/SUCCEEDED/FAILED state, idempotency key and execution timestamps |
| AgentApprovalRequest | One approval gate per run, proposed action/payload, PENDING/APPROVED/REJECTED status, reviewer membership, reason and review timestamps |

LangGraph execution checkpoints are persisted by `PostgresSaver` in PostgreSQL using the AgentRun ID as the thread ID. Those checkpoint tables are managed by LangGraph and are not separate Prisma domain models.
## 4. Important state and integrity rules

- A user must have an active InstitutionMembership to act in an institution context.
- Institution-owned relations use institution-scoped keys; services also scope reads and writes.
- A Prospect may have multiple Applications across offerings; an Application belongs to one Prospect and one ProgramOffering.
- ApplicationChecklistItem preserves a snapshot rather than reading mutable ProgramRequirement rows as its historical requirement state.
- A missing consent grant is not consent. Consent is specific to channel and purpose.
- A CampaignApproval reviewer must be independent from its requester.
- Campaign audience eligibility is checked again at simulated-delivery time.
- Document extraction is not checklist verification. Checklist changes require a human staff action.
- An admission decision is separate from application review and is attributed to an active staff membership.
- An accepted decision creates an OFFERED Enrollment; it does not immediately set the applicant to ENROLLED.
- A deposit is a tracked staff assertion with a reference, not a payment transaction.
- Required EnrollmentTask records must be completed or waived with a reason before final enrollment confirmation.
- Reminder refresh must not create duplicates or reopen acknowledged reminders.
- Agent workflow type is stored on AgentRun and selects the matching graph; only SUPERVISED autonomy is accepted by the agent-run API.
- Agent tool names are allow-listed. Marketing campaign/email DRAFT creation and Admissions reviewer-summary writes require a persisted approval from a different authorized user.
- The Admissions agent write is conditional on an active review with an empty reviewerSummary; it does not update application status, checklist/document state or admission decisions.

## 5. Migrations and seed data

Committed migrations are stored under packages/database/prisma/migrations. Use the Prisma development migration command to create a new migration during local development, then commit both the schema change and generated migration. Apply committed migrations with the deploy command.

The Northstar seed is repeatable and deliberately synthetic. It creates example staff identities, academic programmes, a Fall 2027 cycle, prospects, campaign/consent records, knowledge content, applications and enrollment workflow records. Do not use the seed against a production database.

For current enum definitions, nullability, indexes, unique constraints and relation policies, the source of truth is packages/database/prisma/schema.prisma.
