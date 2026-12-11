# EDMO Documentation

This directory documents the **delivered prototype**, its intended product context, domain model, technical architecture, API surface, verification and remaining production work.

> **Reading rule:** distinguish implemented code from simulated external behavior, advisory AI output and future scope. EDMO is a functional prototype using fictional Northstar University data; it is not approved for real student records or production institutional operations.

## Start here

| Document | What it answers |
|---|---|
| [Prototype Scope](PROTOTYPE-SCOPE.md) | What is implemented, simulated, advisory, not delivered and the precise prototype boundary |
| [Architecture](ARCHITECTURE.md) | Runtime topology, worker boundaries and sequence diagrams for the actual workflows |
| [Data Model](DATA-MODEL.md) | Tenant, academic, marketing, engagement, admissions, enrollment and agent entities |
| [API Reference](API-REFERENCE.md) | Implemented HTTP routes, access context and route-level behavior |
| [Development Plan](DEVELOPMENT-PLAN.md) | Eight milestone delivery record and CI verification coverage |
| [Deployment](DEPLOYMENT.md) | Render preview topology, deployment configuration, secrets and live smoke/agent acceptance tests |

## Product and control documents

| Document | What it answers |
|---|---|
| [Product Requirements Document](PRD.md) | Problem framing, target users, prototype requirements and what remains open |
| [Security and Data Handling](SECURITY.md) | Implemented security baseline, prototype-only protections and production gaps |
| [Agent Execution](AGENT-EXECUTION.md) | Marketing market research and Admissions evidence-review briefing, workflow tools/roles/approval boundaries, real-provider configuration and live acceptance runbook |
| [Agent Responsibility and Authority](AGENTS.md) | Conceptual domain responsibilities versus the agent capabilities actually deployed |

## Architecture decisions

- [ADR 0001 — Modular monolith and background worker](decisions/0001-modular-monolith.md)
- [ADR 0002 — Institution-scoped university domain](decisions/0002-institution-scoped-domain.md)

## Recommended reading order

For a technical reviewer or project evaluator:

1. Read the README at the repository root for setup and the product walkthrough.
2. Read Prototype Scope before interpreting milestone claims or UI screenshots.
3. Read Architecture and Data Model to understand runtime and persistence boundaries.
4. Read API Reference to find the implementation entry points.
5. Read Development Plan and Security to understand CI coverage and limitations.

## Source of truth

Documentation describes the repository at the commit being reviewed. When an endpoint, schema field, workflow or package changes, update the matching documentation in the same pull request. Code and tests remain authoritative if a documented detail and implementation ever disagree.

Northstar University and all records supplied by the seed are fictional.
