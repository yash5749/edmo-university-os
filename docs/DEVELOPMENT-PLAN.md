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

- University knowledge ingestion.
- Retrieval and source citations.
- Student-facing chat endpoint/UI.
- Inquiry capture, duplicate detection and counselor escalation.

## Milestone 6 — Admissions operations

- Applications and requirement checklists.
- Document storage and extraction.
- Validation and reviewer summaries.
- Human review and decision recording.

## Milestone 7 — Enrollment and analytics

- Yield tasks and reminders.
- Funnel and campaign analytics derived from records.
- Role-based workspaces and dashboards.

## Milestone 8 — Hardening and delivery

- End-to-end workflow tests.
- Security, authorization and audit review.
- Error handling and observability.
- Demo dataset and walkthrough.
- Deployment documentation.
