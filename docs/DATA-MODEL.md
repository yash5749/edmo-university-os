# University Domain Model

## Domain boundaries

The relational model separates institutional configuration, identity and membership, recruitment/marketing, applications, documents, human review and enrollment. The same prospect can submit multiple applications across offerings or cycles; a prospect is not an application.

## Core modeling decisions

### Institution tenancy

- An authenticated user is a global identity.
- An InstitutionMembership grants that user a role in one institution.
- Every tenant-owned row carries institutionId.
- Relationships between tenant-owned rows use compound foreign keys containing institutionId plus the related record ID. This makes a cross-institution reference fail at the database layer, not merely in application code.
- Services must still filter and authorize by institution context. Database constraints are defense in depth, not a replacement for authorization.

### Program versus offering

- AcademicProgram is the enduring catalog item (for example, BS-CS).
- AdmissionCycle represents an intake (for example, Fall 2027).
- ProgramOffering joins a program to a cycle and owns the cycle-specific application window, fee and status.
- ProgramRequirement describes requirements configured for that offering.

This avoids putting changing intake deadlines and requirements directly on a program.

### Prospect versus application

- Prospect represents the person/contact in the recruitment funnel.
- Application represents one submission for one program offering.
- attemptNumber allows a controlled repeat application without overwriting a prior attempt.
- Prospect stage is a recruitment summary; application status is the status of an individual submission. They are not interchangeable.

### Requirements are snapshotted

An application's ApplicationChecklistItem copies the requirement code, display name, type and required flag at creation time. If an institution later changes a program offering's requirements, previously submitted applications retain the checklist that applied to them.

### Consent and interactions are event records

Consent is stored as append-only events with channel, purpose, source, notice version and an idempotency key. The current permission must be computed from the latest applicable event; a missing grant is not consent. Interaction records are also deduplicated by a tenant-scoped event key.

### Campaign analytics

Campaigns have saved audience segments and a frozen audience membership snapshot. Messages hold content variants. Campaign events represent delivery/engagement outcomes, while interactions represent a prospect's broader communication timeline.

### Admission decisions and enrollment

- ApplicationReview records reviewer workflow, not an admission outcome.
- ApplicationDecision is an append-only, human-attributed decision event.
- Enrollment and EnrollmentTask are separate from the application decision. An admitted student is not automatically an enrolled student.

## Data lifecycle

~~~text
Institution
  ├── Users through InstitutionMembership
  ├── AcademicProgram + AdmissionCycle
  │     └── ProgramOffering
  │            └── ProgramRequirement
  ├── Prospect
  │     ├── ConsentRecord
  │     ├── Interaction
  │     ├── CampaignAudienceMember
  │     └── Application*
  │            ├── ApplicationChecklistItem
  │            ├── ApplicationDocument
  │            │      └── DocumentExtraction*
  │            ├── ApplicationReview*
  │            ├── ApplicationDecision*
  │            └── Enrollment
  │                   └── EnrollmentTask*
  └── Campaign
        ├── AudienceSegment
        ├── CampaignMessage*
        ├── CampaignAudienceMember*
        └── CampaignEvent*
~~~

(* means one-to-many.)

## Seed institution

Northstar University is fictional and is only a demonstration tenant. The seed is repeatable and uses .example and .test email domains. All program rules, admission decisions, dates, campaign metrics and records are synthetic.

## Important constraints

- Store normalized email separately and use a tenant-scoped unique constraint for prospects.
- Keep money as Decimal plus currency code; do not use floating point.
- Preserve decision history instead of overwriting the audit record.
- Do not store passwords or authentication secrets in the user table in this milestone.
- Documents are metadata plus an object-storage key; raw file bytes do not belong in PostgreSQL.
- Never treat a model-generated extraction as verified academic evidence.
