# Architecture Overview

## Architecture style

Start with a **modular monolith plus a background worker**. The frontend, API and worker are deployable applications in one npm-workspaces monorepo. Domain modules remain independently testable. Split services only when a demonstrated scaling, security or ownership requirement justifies it.

## Runtime components

- `apps/web`: Next.js staff dashboard and prospective-student experience.
- `apps/api`: NestJS HTTP API, authentication boundary and business services.
- `apps/worker`: BullMQ consumers for long-running and retryable tasks.
- `packages/shared`: shared types and contracts.
- `packages/ai-provider`: provider-neutral LLM interfaces and configuration contracts.

## Core boundaries

1. **Domain services own business rules.** Campaign state, consent, application lifecycle and approvals are not decided by free-form model output.
2. **PostgreSQL is the source of truth.** Agents do not own independent copies of institutional records.
3. **Agents use allow-listed tools.** Tool names and arguments are validated against a fixed registry; the model cannot issue SQL or arbitrary API requests. Every write goes through a tenant-scoped domain tool.
4. **Long-running work is asynchronous.** Queues support retries, timeouts and durable execution state.
5. **External side effects are gated.** Campaign sends, financial actions and sensitive communications require authorization.
6. **Human decisions remain human.** Admission decisions, exceptions and disputed academic data are reviewed by authorized personnel. The first marketing workflow requires an independent institution administrator or marketing manager to approve a campaign draft.

## Agent execution model

A user objective is converted into a structured plan with tasks, dependencies, input references, allowed tools and completion criteria. The orchestrator dispatches tasks to specialized agents. Each tool call is validated and recorded. A task may complete, fail, retry, be cancelled or pause for approval. The plan is resumable; it must not rely on conversation memory as its only state store.

LangGraph.js owns stateful orchestration, graph transitions and resumable interrupts. PostgresSaver persists graph checkpoints in PostgreSQL. BullMQ transports start/resume jobs and retries delivery; it is not the workflow state store. AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest remain the application-level audit records.

## AI provider strategy

Domain code depends on the `AiProvider` contract in `packages/ai-provider`, not directly on a vendor SDK. A provider adapter is selected through configuration. The initial scaffold defaults to `mock` so the repository can boot without an API key. Provider-specific clients and structured-output validation are added with the agent-engine milestone.

## Initial local infrastructure

- PostgreSQL 17 for relational data.
- Redis 7.4 for queues and transient coordination.
- Object storage is introduced with document processing.
- Marketing delivery is simulated in Milestone 4; no external email provider or live-send integration exists.
- Student-engagement retrieval uses provider/model-tagged embeddings stored as JSON with hybrid cosine and lexical ranking; this keeps the first prototype on PostgreSQL but is not intended for a large corpus.
- Student-facing conversations use random bearer tokens stored as hashes. Student inquiries remain separate from marketing consent.
- Admissions document bytes are stored in a private local directory outside the web root; only tenant-scoped metadata and opaque storage keys are stored in PostgreSQL. PDF extraction reads text layers and is not OCR.
- Document extraction and reviewer summaries are advisory outputs. Checklist verification, review completion and admission decisions require attributed human staff actions.
- An accepted human admission decision creates an OFFERED enrollment record. Offer acceptance, deposit configuration, staff-verified payment and final enrolment are separate transitions.
- Yield reminders are persisted in-app records generated from task due dates. No external communication or payment is initiated by the prototype.
- Funnel analytics are derived from CRM, application, enrollment and explicit campaign conversion records; rates are snapshots, not cohort-retention analysis.

## Trust boundaries

- Browser input is untrusted.
- Retrieved documents are data, not instructions to agents.
- LLM output is untrusted until schema-validated and policy-checked.
- Provider credentials exist only in local environment variables or a managed secret store.
- All tenant-owned records must be checked against the authenticated institution context.
