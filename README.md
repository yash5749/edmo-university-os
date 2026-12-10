# EDMO University OS

**Agentic University Marketing & Admissions Operations — prototype**

EDMO University OS is an independent prototype exploring how a university can coordinate marketing, student engagement, admissions operations and enrollment through a central orchestrator and specialized AI agents.

> **Prototype status:** Milestone 2 — university domain foundation. PostgreSQL models, Prisma migrations, seed data and NestJS database integration are in place. Agent orchestration and business workflows are still future milestones.

This repository is not production software, is not affiliated with or endorsed by any university or vendor, and must not be used with real student education records.

## Architecture

~~~text
apps/
  web/       Next.js staff dashboard and student experience
  api/       NestJS HTTP API and domain services
  worker/    BullMQ background worker
packages/
  ai-provider/  Provider-neutral LLM contracts
  database/     Prisma schema, migrations, seed and client factory
  shared/       Cross-workspace contracts
docs/           Product, architecture, domain and security docs
~~~

The implementation is a modular monolith plus a background worker. PostgreSQL is the source of truth; Redis/BullMQ handles asynchronous work. Prisma 7 connects to PostgreSQL through the @prisma/adapter-pg driver adapter. The AI interface remains provider-neutral.

## Technology

- Node.js 24.11+
- npm workspaces
- Next.js 16 and React 19
- NestJS 12
- TypeScript 6
- PostgreSQL 17
- Prisma ORM 7 with the PostgreSQL driver adapter
- Redis 7.4 and BullMQ 5
- Provider-neutral AI contracts (mock by default)

## Local setup

~~~bash
git clone https://github.com/yash5749/edmo-university-os.git
cd edmo-university-os
nvm install
nvm use
cp .env.example .env
npm install
docker compose up -d postgres redis
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
npm run dev
~~~

Open:

- Dashboard: http://localhost:3000
- API liveness: http://localhost:4000/api/health
- API readiness (checks PostgreSQL): http://localhost:4000/api/health/ready
- PostgreSQL: localhost:5432
- Redis: localhost:6379

## Database commands

~~~bash
npm run db:generate
npm run db:validate
npm run db:format
npm run db:migrate:dev
npm run db:migrate:deploy
npm run db:seed
npm run db:verify-seed
~~~

Prisma CLI configuration is in packages/database/prisma7.config.ts. The schema is in packages/database/prisma/schema.prisma; migrations are committed under packages/database/prisma/migrations.

## Important domain decisions

- A global user can have memberships in multiple institutions.
- Every institution-owned row is tenant-scoped.
- Compound tenant foreign keys prevent cross-institution relationships at the database layer.
- Programs, admission cycles and program offerings are separate.
- Prospects and applications are separate; a prospect may submit multiple applications.
- Application requirements are snapshotted into checklist items.
- Consent and decision history are retained as events.
- An admission decision is separate from enrollment.
- Documents are stored in object storage; PostgreSQL stores metadata and storage keys.

See docs/DATA-MODEL.md, docs/ARCHITECTURE.md, docs/PRD.md, docs/AGENTS.md and docs/SECURITY.md.

## Current milestone and limitations

Milestone 2 establishes the relational domain and Prisma/NestJS database integration. The dashboard still shows illustrative demo figures. Authentication, agent orchestration, campaign execution, RAG, document OCR and production integrations are not yet implemented.

Northstar University seed records are fictional. Never use real student data in this repository.

## License

No open-source license has been applied yet. All rights are reserved by the repository owner unless a license is added.
