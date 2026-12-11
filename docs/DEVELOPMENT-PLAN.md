# Development Plan

## Milestone 1 — Foundation (current)

- npm workspaces monorepo.
- Next.js dark dashboard shell.
- NestJS API with health endpoint.
- BullMQ worker runtime scaffold.
- PostgreSQL and Redis local infrastructure.
- Shared contracts and provider-neutral AI interface.
- PRD, architecture and agent authority documentation.

**Exit criteria:** install succeeds; web and API build/typecheck; worker builds; Docker Compose configuration is valid; README can be followed by a new contributor.

## Milestone 2 — University domain and data

- Prisma ORM 7 with PostgreSQL adapter.
- Institution, user, role, program, admission cycle and prospect models.
- Consent and interaction records.
- Application and campaign domain boundaries.
- Seed data for a fictional institution.
- Database migrations and repository-level tests.

**Exit criteria:** seeded demo institution can be queried through API services; every tenant-owned query is institution-scoped.

## Milestone 3 — Agent execution engine

- LangGraph.js planning/execution graph with PostgreSQL checkpointing.
- Provider-neutral model adapters: deterministic mock and OpenAI-compatible HTTP.
- Fixed registry of tenant-scoped read tools and one approval-gated campaign-draft tool.
- Persisted AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest audit records.
- BullMQ start/resume dispatch, job retries and stable run/thread identifiers.
- Independent reviewer attribution, rejection, approval and idempotent tool execution.
- Integration verification covering plan creation, tool audits, approval pause/resume, draft-only side effects and tenant scope.

**Exit criteria:** a sample objective creates a structured plan, performs tenant-scoped reads, pauses before a write, resumes only after an independent authorized staff member approves, creates a draft, and records every tool call. Sending and scheduling tools are not registered.

**Prototype limitation:** API request context currently uses development-only institution/membership headers. Production mode rejects these routes until real authentication and session integration exist.

## Milestone 4 — Marketing operations

- Institution-scoped prospect CRM with programme interests and stage filters.
- Validated dynamic segments, preview counts and consent-aware recipient snapshots.
- Provider-neutral AI-assisted campaign email drafts.
- Append-only marketing consent history (grant, denial and revocation).
- Independent campaign approval records and decisions.
- Simulated delivery with a final consent recheck inside a serializable transaction.
- Idempotent SENT/DELIVERED/engagement events and event-derived campaign metrics.

**Exit criteria:** the synthetic Fall 2027 segment resolves three prospects with one marketing-consented recipient and two suppressions; content is generated; requester self-approval is rejected; a separate admin approves; simulated delivery records one delivery and zero external sends; unsubscribe appends a consent revocation; repeated simulation creates no duplicate delivery event; metrics reconcile to stored events.

**Prototype limitation:** EMAIL is the only supported channel and delivery is simulated. Development membership headers are rejected in production.

## Milestone 5 — Student engagement

- Institution-scoped, versioned knowledge sources and text chunking.
- Provider-neutral embeddings with vector provenance metadata.
- Hybrid cosine-similarity and lexical retrieval over PostgreSQL JSON vectors.
- Student chat sessions with hashed bearer tokens, persisted conversation history and per-session throttling.
- Citation allow-list validation; unsupported questions fall back rather than inventing an answer.
- Student inquiry capture with normalized-email prospect reuse and same-conversation idempotency.
- Separate inquiry cases for returning students in new sessions.
- Counselor escalation queue with atomic claim and role-checked resolution.

**Exit criteria:** an anonymous student session is persisted without storing its raw token; the Fall 2027 deadline answer includes a valid university source citation; unsupported questions receive no citation; identical knowledge ingestion is deduplicated; repeat inquiry in one conversation reuses its case; a new conversation reuses the CRM prospect but creates a separate case; a counselor can claim and resolve that escalation.

**Prototype limitations:** staff access still uses development membership headers; public chat is rate-limited per conversation in process memory; knowledge ingestion accepts pasted text and does not crawl URLs; vectors are stored as JSON and searched in application memory, suitable only for a small prototype corpus.

## Milestone 6 — Admissions operations

- Create applications from student inquiries and institution-scoped prospects.
- Validate open programme offerings and snapshot programme requirements per application.
- Enforce application lifecycle transitions and prevent duplicate active applications.
- Upload PDF/text evidence to private local storage with size/type/signature checks, safe names and SHA-256 checksums.
- Serve authenticated staff downloads only; never expose storage paths or public URLs.
- Extract a basic text layer from PDFs/text and generate provider-neutral advisory metadata.
- Persist versioned extraction outputs with confidence and flags; low-confidence and unreadable documents remain NEEDS_REVIEW.
- Require human-attributed checklist verification or reasoned waiver before READY_FOR_REVIEW.
- Generate a neutral AI-assisted reviewer briefing from persisted records.
- Assign reviewer cases, capture human notes, and require a completed review before a human decision.
- Record immutable decision history with a staff identity, rationale and reference.

**Exit criteria:** create an application from a student inquiry; snapshot the three BS-CS requirements; prevent a duplicate active application; keep incomplete evidence in AWAITING_DOCUMENTS; round-trip a private upload and checksum; reject invalid PDF signatures; mark extraction advisory/low-confidence; only human verification/waiver moves an application to READY_FOR_REVIEW; generate a reviewer summary; prevent an unassigned officer from completing the review; require completed review before accepting/rejecting/waitlisting/deferring; update prospect stage only after a human decision.

**Prototype limitations:** private local filesystem storage (not S3), PDF text-layer extraction only (no OCR/scanned-document processing), PDF and plain text only, 10 MB upload limit, development-only staff membership headers, and synthetic data only.

## Milestone 7 — Enrollment and analytics

- Automatically create an OFFERED enrollment and yield tasks after an authorized human ACCEPTED decision.
- Record applicant offer acceptance with a reference and staff attribution.
- Configure deposit amount/currency/due date without processing payment or sending an invoice.
- Record staff-verified deposit amount/reference and enforce an exact amount match.
- Track offer acceptance, deposit, final transcript and orientation tasks.
- Require every required task to be COMPLETED or WAIVED with a reason before a staff member confirms ENROLLED.
- Persist staff-attributed task and final enrollment actions.
- Derive in-app DUE_SOON, DUE_TODAY and OVERDUE reminders from due dates; allow staff acknowledgement/dismissal.
- Derive prospect/application/admission/offer/deposit/enrollment funnel metrics from tenant-scoped records.
- Attribute campaign conversions only from explicit CampaignEvent CONVERTED records.
- Provide an enrollment manager workspace and dashboards.

**Exit criteria:** accepted admission creates one OFFERED enrollment and three yield tasks; unauthorized staff cannot record acceptance; configured deposit is required before payment recording; wrong payment amount is rejected; payment reference and confirming staff are persisted without EDMO handling funds; reminders are correctly classified and idempotent; acknowledged reminders are not reopened; incomplete required tasks block enrolment; final enrolment updates application and prospect stages together; analytics reconcile to seeded and synthetic records.

**Prototype limitations:** offer acceptance/deposit confirmation are staff-recorded, not student self-service/payment-gateway events; reminders are in-app only and refreshed on demand (no external email/SMS or scheduler); campaign conversion events are attribution inputs, not causal proof.

## Milestone 8 — Hardening and delivery

- Staff sign-in using scrypt password verification and revocable 12-hour opaque sessions.
- HttpOnly/SameSite session cookie, Secure in production, and institution membership selection.
- Server-derived tenant context; production requests cannot choose a tenant with caller-supplied headers.
- Domain-service role checks remain in place after session authentication.
- Staff route audit metadata without request bodies or student document/chat content.
- Request IDs and structured request completion/failure logs.
- Authentication integration verification alongside existing domain workflow verifiers.
- Scheduled enrollment reminder refresh through a repeatable worker job (implemented in this milestone).

**Exit criteria:** valid credentials create a hashed session; invalid credentials fail; logout revokes access; inactive memberships are rejected; production tenant headers cannot impersonate a membership; audit records identify actor, tenant, route and response status without sensitive payloads; scheduled reminders are idempotent and do not reopen acknowledged reminders.

**Remaining limitations:** no password reset/MFA/SSO, distributed login throttling, S3 storage, payment provider, student self-service authentication, or production deployment. Local filesystem document storage remains unsuitable for multi-instance production; synthetic demo seed must not be used in production.
