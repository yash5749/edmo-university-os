# ADR 0001: Start with a Modular Monolith and Background Worker

- Status: Accepted
- Date: 2026-12-10

## Context

The product spans marketing, CRM, student engagement, document processing, admissions and enrollment. Building separate microservices for each domain in an early prototype would add deployment, networking, observability and data-consistency work before there is evidence those boundaries need independent deployment.

## Decision

Use a monorepo with a Next.js frontend, NestJS API and a dedicated BullMQ worker. Keep business domains in NestJS modules and agent orchestration in a separate package/module boundary. Use PostgreSQL as the source of truth and Redis for background job delivery.

## Consequences

Positive:
- Faster local development and simpler deployment.
- Clear domain boundaries without distributed transactions.
- Easier end-to-end testing.
- Worker can scale independently from the HTTP API.

Trade-offs:
- API codebase may grow; enforce module boundaries and dependency direction.
- Shared runtime resources require careful capacity planning.
- Service extraction may be needed later if team ownership, security or scaling demands it.
