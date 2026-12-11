# EDMO University OS

**A supervised university-operations prototype spanning marketing, student engagement, admissions and enrollment.**

[![CI](https://github.com/yash5749/edmo-university-os/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yash5749/edmo-university-os/actions/workflows/ci.yml)

> **Prototype status · 12 December 2026**  
> The eight planned delivery milestones are implemented and covered by the repository's CI verification workflow. This is a functional prototype built around fictional Northstar University data. It is **not a production university information system**, is not approved for real student records, and does not provide live email/SMS delivery, payment processing, or autonomous admission decisions.

EDMO demonstrates how one institution-scoped platform can connect prospective-student engagement to recruitment, application review and enrollment follow-through while keeping consequential decisions and external side effects under human control.

## What is delivered

| Area | Delivered in this prototype | Important boundary |
|---|---|---|
| University domain | Institution, memberships, academic programs, admission cycles, offerings, prospects and applications | One fictional institution is seeded for demonstration |
| Staff identity | Password sign-in, institution-membership selection, revocable server-side sessions, role checks and request audit metadata | No SSO, MFA, password recovery or enterprise identity lifecycle |
| Agent execution | Two supervised LangGraph workflows: Marketing Research Copilot and Admissions Review Copilot, with LLM planning/synthesis, fixed tool registries, persisted runs, approval pause/resume and department-specific roles | Requires a real LLM; Marketing additionally requires Tavily. No live sending, admission decisions or payment actions |
| Marketing operations | Prospect CRM, segments, consent history, AI Marketing Copilot, research-backed campaign proposals, email drafts, independent approvals, audience suppression, simulated delivery events and metrics | Delivery is simulated; no email provider is called |
| Student engagement | Student chat, knowledge ingestion from pasted text, retrieval with source citations, inquiry capture and counselor escalation | No URL crawling; retrieval is sized for a small prototype corpus |
| Admissions | Inquiry-to-application flow, private document upload, advisory extraction, checklist review, human decisions and an AI Review Copilot for evidence-completeness briefings | PDF text-layer extraction only; no OCR, authenticity verification or automated decisions |
| Enrollment and yield | Offer acceptance, deposit tracking, staff-verified payment reference, required tasks, enrollment confirmation, reminders and funnel analytics | EDMO does not collect or process money; reminders are in-app only |
| Background jobs | Agent-run start/resume jobs and startup/hourly reminder refresh | Redis/BullMQ transports jobs; PostgreSQL stores business state and graph checkpoints |
| Operations UI | Shared staff workspace shell and dedicated functional workspaces | Overview dashboard contains illustrative sample metrics; inspect feature workspaces for persisted workflow data |

For the exact scope boundary, see [Prototype Scope](docs/PROTOTYPE-SCOPE.md). For a milestone-by-milestone delivery record, see [Development Plan](docs/DEVELOPMENT-PLAN.md).

## Product walkthrough

The demo uses **Northstar University**, a fictional institution, and a synthetic Fall 2027 intake. Its names, programme details, requirements, dates, consent records, application decisions and payment references are illustrative—not real institutional policies.

| Workspace | Local route | What to demonstrate |
|---|---|---|
| University overview | / | Cross-workspace command center and workflow entry points |
| Marketing operations | /marketing | AI Copilot prompt → external market research → audience analysis → sourced strategy/email proposal → independent approval → saved drafts; plus manual campaign workflow |
| Admissions operations | /admissions | AI Copilot prompt → select active application review → inspect sanitized checklist/document metadata → evidence briefing → independent approval → save reviewer summary; final decisions stay human |
| Student engagement | /student-engagement | Approved knowledge sources, ingestion, counselor queue and escalation actions |
| Student chat | /student-chat | Anonymous conversation, cited answers and explicit counselor inquiry |
| Admissions | /admissions | Inquiry conversion, document checklist, extraction, review and staff-attributed decision |
| Enrollment and yield | /enrollment | Offer acceptance, deposit tracking, yield tasks, reminders and conversion analytics |
| Staff sign-in | /login | Session-based staff login and institution membership selection |

The seeded staff identities are fictional. The local password is controlled by DEMO_STAFF_PASSWORD in .env; use the value configured in your local environment and never reuse it for a real account.

## Architecture at a glance

~~~mermaid
flowchart LR
  U[Staff browser] --> W[Next.js web]
  S[Prospective student browser] --> W
  W -->|HTTP /api| A[NestJS API]
  A --> D[(PostgreSQL)]
  A -->|enqueue start / resume| R[(Redis + BullMQ)]
  R --> WK[Background worker]
  WK --> D
  WK -->|LangGraph checkpoint| D
  A -->|private document bytes| FS[Private local storage]
  A -->|production adapter| S3[Private S3-compatible bucket]
  A --> AI[AI provider adapter]
  WK --> AI
~~~

The repository is a modular-monolith monorepo with a separately runnable worker. PostgreSQL is the source of truth. Redis is queue/transport infrastructure. The worker executes the supervised agent graph and scheduled reminder refresh. Document metadata stays in PostgreSQL; document bytes are stored outside the web root.

See [Architecture](docs/ARCHITECTURE.md) for component boundaries and workflow sequence diagrams, and [Data Model](docs/DATA-MODEL.md) for the entity map.

## Technology

| Layer | Technology |
|---|---|
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Lucide React, GSAP |
| API | NestJS 12, TypeScript, class-validator |
| Worker | Node.js, BullMQ 5, LangGraph.js, PostgreSQL checkpointer |
| Persistence | PostgreSQL 17, Prisma ORM 7.10, @prisma/adapter-pg |
| Queue and coordination | Redis 7.4, BullMQ |
| External market research | Tavily Search API adapter with bounded query/result handling and source provenance |

| AI boundary | Provider-neutral @edmo/ai-provider; deterministic mock and OpenAI-compatible adapter |
| Private documents | Local filesystem adapter for development; S3-compatible adapter with AWS Signature Version 4 |
| Repository | npm workspaces monorepo |

Runtime requirements are Node.js >=24.11.0 and npm >=10.0.0.

## Repository map

~~~text
.
├── apps/
│   ├── web/                    # Next.js workspaces and student chat
│   ├── api/                    # NestJS modules, guards and domain services
│   └── worker/                 # Agent graph and enrollment reminder worker
├── packages/
│   ├── database/               # Prisma schema, migrations, seed and client
│   ├── ai-provider/            # Mock and OpenAI-compatible provider adapters
│   └── shared/                 # Queue names and shared TypeScript contracts
├── docs/
│   ├── README.md               # Documentation index
│   ├── PROTOTYPE-SCOPE.md      # Delivered / simulated / not delivered
│   ├── ARCHITECTURE.md         # Runtime and sequence diagrams
│   ├── DATA-MODEL.md           # Entity relationships
│   ├── API-REFERENCE.md        # HTTP route reference
│   ├── PRD.md                  # Product framing and requirements status
│   ├── DEVELOPMENT-PLAN.md     # Milestone delivery record
│   ├── SECURITY.md             # Implemented controls and open gaps
│   ├── AGENT-EXECUTION.md      # Supervised agent workflow
│   └── AGENTS.md               # Agent responsibility and authority model
└── docker-compose.yml          # Local PostgreSQL and Redis only
~~~

## Deploy a synthetic preview on Render

The repository includes a Render Blueprint. See [Render Preview Deployment and Acceptance](docs/DEPLOYMENT.md) for its free-tier topology, required secrets, live-provider setup and post-deploy smoke test. This is a temporary synthetic-data preview, not a production environment.

## Run locally

### 1. Configure the environment

~~~bash
git clone https://github.com/yash5749/edmo-university-os.git
cd edmo-university-os
nvm install
nvm use
cp .env.example .env
~~~

Review .env before continuing. The committed defaults are for a local synthetic demo only. In particular, do not use the example database password or demo staff password outside a disposable development environment. To run either live agent, set AI_PROVIDER=openai-compatible, AI_API_KEY and AI_MODEL in .env; the default mock provider is intentionally not accepted for live agent runs. Add TAVILY_API_KEY to enable external market research for the Marketing Copilot. The Admissions Copilot uses internal application data and does not require Tavily.

### 2. Install and start infrastructure

~~~bash
npm ci
docker compose up -d postgres redis
~~~

Docker Compose starts **only PostgreSQL and Redis**. The web app, API and worker are started by the npm workspace scripts.

### 3. Generate the Prisma client, migrate and seed

~~~bash
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
npm run db:verify-seed
~~~

The seed is designed to be repeatable and creates the fictional Northstar University demo records. Never run the demo seed against a production database.

### 4. Start the application

~~~bash
npm run dev
~~~

The root development command first builds the runtime packages, then starts the web app, API and worker together.

| Service | Local address |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:4000/api |
| API liveness | http://localhost:4000/api/health |
| API readiness | http://localhost:4000/api/health/ready |
| PostgreSQL | localhost:5432 |
| Redis | localhost:6379 |

### Useful commands

| Command | Purpose |
|---|---|
| npm run dev | Build runtime packages and start web, API and worker |
| npm run build | Build runtime packages, API, worker and web |
| npm run typecheck | Generate Prisma client, build packages and type-check workspaces |
| npm run format:check | Check Prettier formatting |
| npm run infra:up / npm run infra:down | Start / stop local PostgreSQL and Redis |
| npm run db:validate | Validate Prisma schema |
| npm run db:migrate:dev -- --name descriptive_change | Create a development migration |
| npm run db:migrate:deploy | Apply committed migrations |
| npm run db:seed | Seed synthetic Northstar data |
| npm run db:verify-seed | Verify seeded records |
| npm run verify:agent-run --workspace @edmo/worker | Verify marketing research, bounded follow-up, cited proposal, campaign + email drafts and approval/rejection using fixtures |
| npm run verify:admissions-agent --workspace @edmo/worker | Verify admissions queue/packet tools, advisory briefing, independent approval, rejection blocking and no application/checklist/decision changes |
| npm run verify:marketing | Verify marketing lifecycle |
| npm run verify:student-engagement | Verify knowledge, conversation, inquiry and escalation flow |
| npm run verify:admissions | Verify application/document/review/decision lifecycle |
| npm run verify:enrollment | Verify enrollment, task and analytics lifecycle |
| npm run verify:enrollment-reminders --workspace @edmo/worker | Verify reminder classification and idempotency |
| npm run verify:auth | Verify staff login/session behavior |
| npm run verify:storage | Verify private storage adapter behavior, including S3-compatible signing against a local test server |
| npm run verify:redis-config | Verify REDIS_URL parsing, TLS, authentication and local Redis fallback |

### Deployment smoke test

After deploying the Render Blueprint and setting the generated demo password, run:

~~~bash
EDMO_WEB_URL=https://edmo-web.onrender.com \\
SMOKE_STAFF_EMAIL=admin@northstar.example \\
SMOKE_STAFF_PASSWORD='your-generated-demo-password' \\
node scripts/smoke-test-deployment.mjs
~~~

The script checks web routes, database/Redis readiness, unauthenticated access rejection, login cookie forwarding, authenticated agent-run access and logout/session revocation. See [Deployment](docs/DEPLOYMENT.md) for the full live-agent acceptance procedure.

## CI

The GitHub Actions workflow at .github/workflows/ci.yml runs npm ci, Prisma validation/client generation, migrations, two seed passes, seed verification, all workflow verifiers, type-checking and production builds. Passing CI demonstrates that these automated prototype checks pass; it does not constitute production security, provider integration, load or usability certification.

## Prototype boundaries

EDMO is intentionally explicit about what it does not do:

- It does not send real email, SMS or social messages. Marketing delivery records synthetic events only.
- It does not buy ads, manage advertising accounts, or execute campaign spend.
- It does not accept/reject applicants autonomously. Model extraction and reviewer briefings are advisory.
- It does not perform OCR or process scanned-image PDFs.
- It does not process deposits or connect to a payment gateway. Staff record an externally verified payment reference.
- It does not crawl external URLs for the student knowledge base.
- It does not implement a general multi-agent workforce. It implements two supervised workflows: marketing research/campaign drafting and admissions evidence-completeness briefing. Final admissions decisions and external communications remain human-controlled or simulated.
- It does not integrate with a live SIS, CRM, LMS, Slate, Salesforce or university identity provider.
- It is not certified for FERPA, CAN-SPAM, TCPA or other regulatory compliance and must not be used with real student education records.

A detailed boundary and next-scope list is maintained in [Prototype Scope](docs/PROTOTYPE-SCOPE.md) and [Security](docs/SECURITY.md).

## Documentation

Start at the [documentation index](docs/README.md). The most useful references are:

- [Prototype scope and delivered capabilities](docs/PROTOTYPE-SCOPE.md)
- [Architecture and workflow diagrams](docs/ARCHITECTURE.md)
- [Data model and entity relationships](docs/DATA-MODEL.md)
- [API route reference](docs/API-REFERENCE.md)
- [Product requirements](docs/PRD.md)
- [Milestone delivery status](docs/DEVELOPMENT-PLAN.md)
- [Security and prototype limitations](docs/SECURITY.md)
- [Agent execution model and live acceptance runbook](docs/AGENT-EXECUTION.md)

## Project identity

EDMO University OS is an independent software prototype. Northstar University and all associated names, users, programmes, application records and dates are fictional.
