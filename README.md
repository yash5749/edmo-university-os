# EDMO University OS

**Agentic University Marketing & Admissions Operations — prototype**

EDMO University OS is an independent prototype exploring how a university can coordinate marketing, student engagement, admissions operations and enrollment through a central orchestrator and specialized AI agents.

> **Prototype status:** Milestone 1 — foundation scaffold. The dashboard currently contains illustrative demo data. The API exposes a health endpoint. The worker runtime is ready for the agent execution milestone. Marketing, admissions and agent workflows are not implemented yet.

This repository is not production software, is not affiliated with or endorsed by any university or vendor, and must not be used with real student education records.

## Product direction

The product vision is to coordinate the student lifecycle: market and program intelligence; prospective-student acquisition and lead nurturing; student conversations and inquiry capture; application and document processing; human-led admissions review; admitted-student engagement and enrollment; and campaign, funnel and operational analytics.

The first prototype will focus on four end-to-end workflows: marketing campaign preparation and simulated execution, student engagement and lead capture, application document processing and reviewer preparation, and admitted-student follow-through.

## Architecture

```text
apps/
  web/       Next.js staff dashboard and student experience
  api/       NestJS HTTP API and domain services
  worker/    BullMQ background worker
packages/
  shared/       Cross-workspace contracts
  ai-provider/  Provider-neutral LLM interface
docs/           Product, architecture, security and delivery docs
```

The first implementation is a modular monolith plus a background worker. PostgreSQL is the source of truth; Redis/BullMQ handles asynchronous work. The AI interface is provider-neutral. LangGraph.js is planned for stateful orchestration in a later milestone, while provider-specific model clients will be added behind the shared AI contract.

See [Architecture](docs/ARCHITECTURE.md), [PRD](docs/PRD.md), [Agent responsibilities](docs/AGENTS.md), [Security baseline](docs/SECURITY.md) and [Development plan](docs/DEVELOPMENT-PLAN.md).

## Technology

- Node.js 24.11+
- npm workspaces
- Next.js 16, React 19 and Tailwind CSS 4
- NestJS 12 and TypeScript 6
- PostgreSQL 17
- Redis 7.4 and BullMQ 5
- Provider-neutral AI contracts (mock by default)

## Prerequisites

- Node.js 24.11 or newer (Node 24 or 26 LTS recommended)
- npm 10 or newer
- Docker Engine and Docker Compose plugin

## Local setup

```bash
git clone https://github.com/yash5749/edmo-university-os.git
cd edmo-university-os
nvm install
nvm use
cp .env.example .env
npm install
docker compose up -d postgres redis
npm run dev
```

Open:
- Dashboard: http://localhost:3000
- API health: http://localhost:4000/api/health
- PostgreSQL: localhost:5432
- Redis: localhost:6379

The initial health endpoint does not yet query PostgreSQL or Redis. Database schema and application connectivity are part of Milestone 2.

## Useful commands

```bash
npm run dev:web
npm run dev:api
npm run dev:worker
npm run typecheck
npm run build
npm run format
npm run format:check
npm run infra:up
npm run infra:down
```

## Environment variables

Copy `.env.example` to `.env`. The default `AI_PROVIDER=mock` does not require a model API key. Provider adapters are intentionally deferred until the agent execution milestone. Never commit `.env` or real credentials.

Run `npm install` to generate `package-lock.json`, then commit it so subsequent installs are reproducible.

## Current milestone and limitations

Milestone 1 provides the monorepo, dark dashboard shell, API health check, worker runtime, local Postgres/Redis services, shared contracts and provider-neutral AI interfaces. It does not yet provide authentication, Prisma models, live LLM calls, agent orchestration, campaign execution, document processing or production integrations.

All dashboard figures are illustrative. No email, SMS, advertising or university-system integration is active.

## Development principles

- Domain services own business rules; agents use validated tools.
- Institution/tenant scope is required for university-owned records.
- External communications and spend require policy checks and authorization.
- Admissions decisions remain with authorized humans.
- Agent plans, tool calls, approvals and outcomes must be auditable.
- Use synthetic data only in this prototype.

## License

No open-source license has been applied yet. All rights are reserved by the repository owner unless a license is added.
