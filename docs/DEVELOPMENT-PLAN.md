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

- LangGraph.js orchestrator.
- Provider adapters behind `AiProvider`.
- Agent and tool registries.
- Persisted run/task/checkpoint state.
- BullMQ job dispatch, idempotency and retries.
- Approval requests and resumable execution.

**Exit criteria:** a sample goal creates a plan, delegates a task, records tool calls and pauses/resumes at an approval gate.

## Milestone 4 — Marketing operations

- Prospect CRM and segmentation.
- Campaign drafts and content generation.
- Consent-aware recipient resolution.
- Human approval and simulated delivery.
- Campaign event tracking and metrics.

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
