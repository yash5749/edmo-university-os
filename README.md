# EDMO University OS

**Agentic University Marketing & Admissions Operations — prototype**

> **Milestone 2:** University domain foundation. Prisma 7 schema, database adapter, repeatable Northstar demo seed and NestJS database integration are implemented. Marketing and admissions workflows and agent orchestration remain later milestones.

This is an independent prototype and is not affiliated with a university or vendor. Never use real student education records in this repository.

## Architecture

~~~text
apps/
  web/       Next.js dark dashboard
  api/       NestJS HTTP API and domain services
  worker/    BullMQ background worker
packages/
  database/     Prisma schema, migrations, seed and client
  ai-provider/  Provider-neutral LLM contracts
  shared/       Shared TypeScript contracts
docs/            Product, domain, architecture and security docs
~~~

PostgreSQL is the source of truth. Redis/BullMQ handles asynchronous jobs. Prisma 7 connects to PostgreSQL through `@prisma/adapter-pg`. Domain code does not depend directly on a model vendor.

## Stack

- Node.js 24.11+, npm workspaces
- Next.js 16, React 19
- NestJS 12, TypeScript 6
- PostgreSQL 17, Prisma ORM 7.10
- Redis 7.4, BullMQ 5

## Local setup

~~~bash
git clone https://github.com/yash5749/edmo-university-os.git
cd edmo-university-os
nvm install
nvm use
cp .env.example .env
npm ci
docker compose up -d postgres redis
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
npm run dev
~~~

Prisma migrations are versioned in `packages/database/prisma/migrations/`. Use `migrate dev` to create new migration files during development and commit them with the schema change. Use `migrate deploy` for local setup, CI and hosted environments. The committed lockfile supports reproducible `npm ci` installs.

Dashboard: http://localhost:3000  
API liveness: http://localhost:4000/api/health  
API readiness (checks PostgreSQL): http://localhost:4000/api/health/ready

## Agent execution prototype

Milestone 3 adds a supervised marketing workflow with LangGraph.js, PostgreSQL checkpoints, BullMQ job dispatch, provider-neutral planning, an allow-listed tool registry and a human approval pause.

The initial tools only read institution programme/cycle data and create a campaign in `DRAFT` after independent approval. No send/schedule tool exists. A different active institution administrator or marketing manager must review the proposal.

For local prototype requests the API expects `x-institution-id` and `x-membership-id` headers. Creating a run also requires `Idempotency-Key`. Production mode rejects these development headers. A real authentication/session integration is required before deployment.

After starting PostgreSQL and Redis and seeding Northstar University:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

## Agent execution prototype

Milestone 3 adds a supervised marketing workflow with LangGraph.js, PostgreSQL checkpoints, BullMQ dispatch, provider-neutral planning, a fixed tool registry and a human approval pause.

The first tools only read institution-scoped programmes/open admission cycles and create a campaign in `DRAFT` after approval. There is no send or schedule tool. A different active institution administrator or marketing manager must review the proposal.

For local prototype requests the API expects `x-institution-id` and `x-membership-id` headers; run creation also requires `Idempotency-Key`. Production mode rejects these development headers. A real authentication/session integration is required before deployment.

After starting PostgreSQL and Redis, applying migrations and seeding Northstar University:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

## Agent execution prototype

Milestone 3 adds a supervised marketing workflow with LangGraph.js, PostgreSQL checkpoints, BullMQ dispatch, provider-neutral planning, a fixed tool registry and a human approval pause.

The first tools only read institution-scoped programmes/open admission cycles and create a campaign in `DRAFT` after approval. There is no send or schedule tool. A different active institution administrator or marketing manager must review the proposal.

For local prototype requests the API expects `x-institution-id` and `x-membership-id` headers; run creation also requires `Idempotency-Key`. Production mode rejects these development headers. A real authentication/session integration is required before deployment.

After starting PostgreSQL and Redis, applying migrations and seeding Northstar University:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

## Database commands

~~~bash
npm run db:generate
npm run db:validate
npm run db:format
npm run db:migrate:dev -- --name descriptive_change
npm run db:migrate:deploy
npm run db:seed
npm run db:verify-seed
~~~

Prisma config: `packages/database/prisma.config.ts`. Schema: `packages/database/prisma/schema.prisma`.

## Important domain choices

- Global users with institution-specific memberships and roles.
- Institution-scoped records and compound tenant foreign keys.
- Separate program catalog, admission cycle and cycle-specific offering.
- Prospects distinct from applications.
- Application checklist snapshots rather than mutable references to current requirements.
- Append-only consent and decision history.
- Human review and decision separated from enrollment.
- Document metadata in PostgreSQL; bytes in object storage.

Northstar University and its sample data are fictional. Requirements, deadlines, consent records and decisions are not real institutional policy.


## Marketing operations (Milestone 4)

Milestone 4 adds a consent-aware prospect CRM, validated audience segments, AI-assisted email drafts, independent human campaign approval, simulated delivery and event-derived metrics.

Open the workspace at `http://localhost:3000/marketing`. The local demo uses seeded Northstar University and a staff-role selector to exercise separate marketing-manager and institution-admin identities. Development requests use `x-institution-id` and `x-membership-id`; production rejects these headers.

Only EMAIL is supported. Simulated delivery records synthetic SENT/DELIVERED events and never calls an email provider. Consent is re-checked immediately before each simulated delivery. An unsubscribe engagement appends a REVOKED marketing-consent record.

After migrations and seed, verify the full campaign lifecycle with `npm run verify:marketing`.


## Student engagement (Milestone 5)

- Student-facing chat: `http://localhost:3000/student-chat`
- Staff knowledge and counsellor workspace: `http://localhost:3000/student-engagement`
- Start a chat with `POST /api/student-engagement/institutions/northstar-university/conversations`; send messages using the returned `x-student-session-token` at `/api/student-engagement/conversations/:conversationId/messages`.
- Students can explicitly submit a counsellor inquiry. Repeated submission in one conversation is deduplicated; a new conversation reuses the normalized-email CRM prospect but creates a separate inquiry case.
- Staff can index approved pasted text and claim/resolve counsellor escalations. URL crawling is not enabled, and the AI does not make admissions decisions.

Verify the lifecycle after migrations and seeding with `npm run verify:student-engagement`.


## Admissions operations (Milestone 6)

- Staff workspace: `http://localhost:3000/admissions`
- Create an application from a student inquiry and an open programme offering. Programme requirements are snapshotted to the application.
- Upload PDF/text evidence through the admissions staff API. Files are written to `.private-documents/` by default, outside Next.js public assets. Override with `DOCUMENT_STORAGE_ROOT` for a private mounted volume.
- Staff download route: `GET /api/admissions/staff/documents/:documentId/download` after supplying the development staff headers.
- Extraction is advisory; unreadable/scanned PDFs require manual inspection. The prototype does not perform OCR.
- Required checklist items must be human-verified or waived before a reviewer can be assigned. A completed human review is required before a staff-attributed admission decision.

Run the lifecycle verifier after migrations and seeding:

~~~bash
npm run verify:admissions
~~~


## Enrollment and analytics (Milestone 7)

- Staff workspace: `http://localhost:3000/enrollment`
- A human `ACCEPTED` admissions decision creates an `OFFERED` enrollment and yield tasks; it does not automatically enrol the student or send an offer.
- An `ENROLLMENT_MANAGER` or `INSTITUTION_ADMIN` records offer acceptance, configures deposit tracking, records an externally verified payment reference, updates yield tasks and confirms enrolment.
- The application/prospect move to `ENROLLED` only after a deposit is recorded and all required tasks are completed or waived with a reason.
- Reminder refresh derives `DUE_SOON`, `DUE_TODAY` and `OVERDUE` records from task due dates. Reminders are in-app only; no emails or SMS are sent.
- Analytics are derived from institution-scoped prospect/application/enrollment records and explicit campaign `CONVERTED` events. They do not claim campaign causality.

Run `npm run verify:enrollment` after migrations and seed.

## Staff API authentication

After starting PostgreSQL and running migrations and the seed, the fictional Northstar demo accounts use the local-only password in `DEMO_STAFF_PASSWORD` (default: `NorthstarDemo!2027`). Sign in:

```bash
curl -i -c cookies.txt -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@northstar.example","password":"NorthstarDemo!2027"}'

curl -b cookies.txt http://localhost:4000/api/auth/session
curl -b cookies.txt -X POST http://localhost:4000/api/auth/logout
```

Select a membership with `POST /api/auth/membership` and body `{"membershipId":"..." }` when the account belongs to multiple institutions. The selected membership determines tenant scope. The session cookie is HttpOnly; browser JavaScript must not read or persist its token. Local development may still use the development context endpoints and tenant headers. Those headers are rejected in production.

Staff request IDs are returned in `X-Request-Id`; authenticated staff route access metadata is persisted in `audit_logs`. The demo credentials are synthetic local/test data only.

The worker performs one enrollment reminder refresh at startup and schedules an hourly repeatable BullMQ job. Reminders are in-app only; the system does not send enrollment email or SMS.

### Private application-document storage

Use `DOCUMENT_STORAGE_PROVIDER=local` for local development. Production defaults to `s3` and rejects local filesystem storage. Configure `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and optionally `S3_ENDPOINT` / `S3_SESSION_TOKEN`. The endpoint must use HTTPS in production and the bucket must remain private. Configure bucket-side encryption, lifecycle and recovery policies separately. The API uses AWS Signature Version 4 and does not expose object URLs.

Run `npm run verify:storage` to exercise the S3-compatible adapter against a local HTTP test server.
