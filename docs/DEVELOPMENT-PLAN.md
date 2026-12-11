# Development Plan and Delivery Record

**Status date:** 12 December 2026

This plan records the delivered prototype state. It is not a statement of production readiness. Every milestone below has implementation in the repository and a corresponding automated verifier or set of CI checks.

## Milestone summary

| # | Milestone | Delivered outcome | Verification |
|---:|---|---|---|
| 1 | Foundation | npm workspaces; Next.js web app; NestJS API; BullMQ worker; PostgreSQL/Redis local infrastructure; shared contracts; provider interface | CI install, type-check and build |
| 2 | University domain | Prisma 7 schema, migrations, tenant-scoped relationships and repeatable Northstar seed | Prisma validate, migrations, seed twice, seed verifier |
| 3 | Agent execution | Two supervised LangGraph workflows: Marketing Research Copilot (external search, internal programme/cycle/CRM tools, bounded observe-and-follow-up, cited campaign/email proposal) and Admissions Review Copilot (sanitized application packet, evidence briefing, no admission decision); workflow-specific tool registries and approval gates | verify:agent-run; verify:admissions-agent |
| 4 | Marketing operations | CRM, consent, segments, campaign drafts, approval, simulated delivery and event metrics | verify:marketing |
| 5 | Student engagement | Knowledge ingestion, retrieval/citations, student conversations, inquiries and counselor escalation | verify:student-engagement |
| 6 | Admissions | Application workflow, private documents, advisory extraction, human checklist/review/decision | verify:admissions; verify:storage |
| 7 | Enrollment and analytics | Offer/deposit tracking, tasks, enrollment confirmation, reminders and funnel metrics | verify:enrollment; verify:enrollment-reminders |
| 8 | Hardening baseline | Staff sessions, membership selection, role checks, tenant context, request audit metadata and scheduled reminder worker | verify:auth; full CI |

## Milestone detail

### 1. Foundation — implemented

- npm workspaces monorepo with apps/web, apps/api, apps/worker and shared packages.
- Next.js/React staff application and student chat route.
- NestJS HTTP API with health and readiness endpoints.
- BullMQ worker runtime.
- PostgreSQL and Redis in Docker Compose.
- Shared contracts and provider-neutral AI interface.

### 2. University domain and data — implemented

- Institution, global user, institution membership and role.
- Academic programme, admission cycle, programme offering and requirement catalog.
- Prospects, consent records, interactions and campaign domain.
- Application and application requirement snapshots.
- Institution IDs and composite relationships for tenant-owned domain data.
- Versioned migrations and idempotent Northstar demo seed.

### 3. Agent execution engine — implemented as two supervised department workflows

**Marketing Research Copilot**
- LangGraph.js graph with PostgreSQL checkpoints and BullMQ start/resume dispatch.
- OpenAI-compatible provider adapter for live planning, research reflection and campaign synthesis; deterministic mock is rejected for live agent runs.
- Tavily external market search with bounded query/result handling and source metadata.
- Five registered tools: programme read, open admission-cycle read, external market search, aggregate CRM audience analysis and approval-gated campaign + email draft creation.
- Evidence observation and one bounded follow-up pass of at most two extra searches.
- Source-backed findings with exact returned-URL validation and persisted proposal.
- Marketing Copilot prompt, execution timeline, cited findings and independent reviewer controls.

**Admissions Review Copilot**
- Separate LangGraph graph selected by AgentRun.workflowType.
- Reads eligible application review queues and a privacy-filtered application packet.
- Exposes only programme/intake, checklist status, document status and extraction metadata; no applicant contact details or document contents are sent to the model.
- Produces an advisory reviewer briefing and deterministic evidence-readiness classification.
- Independent approval is required before saving reviewerSummary to an active application review.
- Cannot update checklist/document state, complete a review, change application status or record admission decisions.
- Admissions Copilot prompt, execution timeline, recent run history and reviewer controls in the Admissions workspace.

**Shared controls**
- Workflow-specific roles, fixed tool registries, idempotent tool-call audit, persisted AgentRun/AgentTask/AgentToolCall/AgentApprovalRequest and independent requester/reviewer enforcement.

**Not delivered in this milestone:** a general multi-agent workforce, arbitrary tool generation, external communication, scheduling, payment or admissions-decision tools. Live model/search calls require credentials; CI uses deterministic fixtures. The fixtures verify workflow and authority boundaries, not provider connectivity or output quality. The live acceptance procedure is documented in [Agent Execution](AGENT-EXECUTION.md).

### 4. Marketing operations — implemented; delivery simulated

- Institution-scoped prospect CRM and dynamic segments.
- Consent history by channel and purpose.
- AI-assisted email draft generation.
- Audience resolution and suppression.
- Independent campaign approval.
- Final consent recheck when running simulated delivery.
- Synthetic event persistence and event-derived campaign metrics.

**Boundary:** no real email provider, sends, scheduling, ad account or external delivery webhooks.

### 5. Student engagement — implemented for a small prototype corpus

- Pasted-text knowledge source ingestion and chunking.
- Embeddings with provider/model provenance stored with PostgreSQL records.
- Hybrid cosine and lexical ranking.
- Student conversation/session tokens and persisted history.
- Citation validation and unsupported-answer fallback.
- Inquiry capture with normalization/deduplication.
- Counselor escalation claim and resolution.

**Boundary:** no URL crawling, vector database, large-corpus retrieval infrastructure or distributed chat rate limiter.

### 6. Admissions operations — implemented with human control

- Inquiry-to-application creation and requirement snapshots.
- Application lifecycle validation.
- Private PDF/plain-text document upload and download.
- Local filesystem and S3-compatible private storage adapters.
- Text-layer extraction and advisory extraction metadata.
- Human checklist verification/waiver, review assignment and completion.
- Human-attributed admission decisions with rationale and reference.

**Boundary:** no OCR, no scanned-document understanding and no autonomous decisions. The real S3 account/bucket is not provisioned by repository CI.

### 7. Enrollment and analytics — implemented with staff-recorded financial references

- ACCEPTED admission decision creates OFFERED enrollment plus yield tasks.
- Staff-recorded offer acceptance and external payment reference.
- Exact configured amount check, task completion/waiver gate and staff confirmation.
- In-app reminder refresh and acknowledgement/dismissal.
- Startup reminder refresh and hourly repeatable BullMQ job.
- Record-derived funnel and explicit campaign conversion analytics.

**Boundary:** no payment gateway, invoicing, bank reconciliation or outbound reminder channel.

### 8. Authentication, audit and delivery hardening — implemented as a prototype baseline

- Scrypt password verification and hashed opaque staff session tokens.
- HttpOnly, SameSite=Strict cookies; Secure in production; 12-hour expiry.
- Membership selection and server-derived tenant context.
- Production rejection of development tenant headers.
- Staff route audit metadata and request IDs.
- S3-compatible adapter and CI verification.
- Automated workflow verification integrated into GitHub Actions.

**Remaining production work:** MFA/SSO, password recovery, distributed throttling, formal retention/export controls, external secrets and object-storage policy configuration, operational monitoring, load/penetration testing and production deployment.

## Current CI sequence

The workflow .github/workflows/ci.yml performs:

1. npm ci from the committed lockfile.
2. Prisma validation and client generation.
3. Apply committed migrations.
4. Run the seed twice and verify synthetic records.
5. Build runtime packages.
6. Verify staff authentication/session revocation.
7. Verify the private-document S3-compatible adapter against a local test server.
8. Verify the marketing research graph and the admissions review graph, including independent approvals, rejection paths and their domain-write boundaries.
9. Verify marketing operations.
10. Verify student engagement.
11. Verify admissions.
12. Verify enrollment and analytics.
13. Verify enrollment reminder worker behavior.
14. Type-check and build all applications.

## Future work — not part of the delivered prototype

Prioritize future work only after deciding which production boundary is needed:

- Production tenant onboarding and institutional configuration.
- Enterprise identity (SSO, MFA, recovery, session lifecycle).
- Real email/SMS provider and consent-aware webhook reconciliation.
- SIS/CRM/LMS integrations with explicit data ownership and sync rules.
- Real payment-provider integration and finance reconciliation.
- OCR/document processing service with evidence and confidence thresholds.
- Vector search infrastructure and knowledge-source lifecycle/versioning.
- Expanded agent specialists with separate, permission-scoped tool registries and human approval policies.
- Live model/search acceptance runs, an evaluation set for grounding and prompt-injection resistance, model-call cost/latency tracing and quality monitoring.
- Production telemetry, alerting, backups/restore drills, load testing and security assessment.

These items are future scope, not features implied by the current prototype milestone completion.
