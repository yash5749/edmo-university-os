# Prototype Scope and Delivery Statement

**Status date:** 12 December 2026  
**Product:** EDMO University OS  
**Delivery classification:** Functional workflow prototype; not production-ready software

## 1. Purpose

EDMO demonstrates a unified, institution-scoped workflow across the prospective-student lifecycle:

**Recruitment → student engagement → application → human admission decision → enrollment follow-through.**

The prototype combines conventional domain services with a constrained, supervised AI workflow. Deterministic business rules own state transitions; models provide drafts or advisory outputs; authorized staff retain responsibility for consequential decisions.

The demo institution, Northstar University, is fictional. Its Fall 2027 intake, staff members, prospects, applicants, programme requirements, policy text and payment references are synthetic.

## 2. What “delivered” means

| Label | Meaning |
|---|---|
| **Implemented** | Application code exists and is exercised by a repository verification workflow. |
| **Simulated** | The application records a representative outcome, but does not call the real external system or perform the real-world side effect. |
| **Advisory** | An AI-generated output supports a human workflow; it is not an authoritative decision or verification. |
| **Not delivered** | The capability is a future integration, production requirement or intentionally excluded action. |

“Implemented” does not mean production-certified. CI verifies repository scenarios, type-checks and builds. It does not test live vendor accounts, institutional policy, operational readiness, penetration resistance, high-load behavior, disaster recovery or legal compliance.

## 3. Delivered capability matrix

### 3.1 Platform foundation and university domain

**Implemented**
- npm workspaces monorepo with separate web, API and worker applications.
- PostgreSQL persistence through Prisma 7 and the PostgreSQL adapter.
- Institution, user and membership model with institution-scoped domain records.
- Programme, admission cycle, programme offering and requirement catalog.
- Prospect and application kept as separate domain concepts.
- Versioned Prisma migrations and repeatable synthetic Northstar seed.
- Redis/BullMQ infrastructure for background job transport.

**Boundary**
- The database model supports institution-scoped relationships, but the repository only seeds one fictional institution.
- Docker Compose provisions PostgreSQL and Redis only; it is not a complete production deployment topology.

### 3.2 Staff identity, authorization and audit

**Implemented**
- Staff login using a per-user scrypt password hash.
- Random opaque session tokens; only token hashes are stored in PostgreSQL.
- HttpOnly, SameSite=Strict session cookie; production cookies use Secure.
- Twelve-hour session expiry and server-side logout revocation.
- Institution membership selection for accounts with multiple active memberships.
- Staff context derived from the selected session membership.
- Role checks in domain services and a staff authentication guard.
- Development-only tenant headers for local workflow testing; production rejects these headers.
- Request IDs and staff route audit metadata persisted without request bodies or document/chat content.

**Not delivered**
- SSO/SAML/OIDC, MFA, password reset, account recovery, distributed login throttling, advanced session management or an enterprise identity lifecycle.
- Independent penetration testing or an enterprise security certification.

### 3.3 Supervised agent execution

**Implemented**
- Two explicit workflow types persisted on AgentRun: MARKETING_RESEARCH and ADMISSIONS_REVIEW.
- Provider-neutral LLM boundary; both live agent workflows reject deterministic mock mode and require a real OpenAI-compatible provider.
- Marketing Research Copilot: institution-owned programme and audience selection, two to four initial external search queries, programme/cycle reads, aggregate CRM audience analysis, evidence reflection with at most two follow-up searches, source-backed strategy/email proposal and atomic campaign + email DRAFT creation after independent approval.
- Admissions Review Copilot: selects an eligible application/review pair from the active institution review queue, reads a sanitized application packet, classifies evidence readiness, generates an advisory reviewer briefing and saves it to ApplicationReview.reviewerSummary only after independent approval.
- Marketing external market search through the Tavily Search API, with source URL/title/snippet/retrieval metadata and URL allow-list validation.
- Admissions tools expose no applicant contact details, document file names, document bytes or extracted personal values to the model.
- Persisted AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest records, BullMQ start/resume jobs and LangGraph PostgreSQL checkpoints.
- Workflow-specific staff role checks and independent requester/reviewer enforcement.
- Marketing and Admissions Copilot entry points, task timelines, persistent run history, proposal/evidence display and approval controls in their respective workspaces.

**Required configuration**
- AI_PROVIDER=openai-compatible, AI_API_KEY (or OPENAI_API_KEY), AI_MODEL, and optional AI_BASE_URL for both agent workflows.
- TAVILY_API_KEY for Marketing Research Copilot only.
- The default .env.example remains AI_PROVIDER=mock; live agent runs fail clearly until real provider credentials are configured. CI uses deterministic fixtures and does not claim live LLM or external search execution.

**Simulated / constrained**
- Marketing campaign and email records remain DRAFT. No email is scheduled or delivered.
- Research sources and model analysis are evidence for staff; the prototype does not independently verify external claims or university policy. A URL allow-list check proves that a source URL came from the search adapter, not that the claim is true. Dedicated prompt-injection defenses and live research-quality evaluations are not implemented.
- Marketing reflection permits one bounded follow-up pass with at most two extra queries.
- Admissions briefing saves only to an active review with an empty reviewerSummary. It does not change application status, checklist or document status, reviewer notes or admission decisions.
- Admissions readiness classification is based on existing application checklist/document states; the agent does not inspect original document bytes.

**Not delivered**
- A general-purpose autonomous workforce or separate deployed agents for all five conceptual domains.
- Arbitrary tools, unrestricted browser/URL access, SQL, shell, campaign sending, scheduling, ad spend, payment tools, scholarship actions or admission-decision tools.
- Autonomous document authenticity verification, checklist verification, review completion or admission decisions.
- Live campaign analytics or external provider delivery confirmation.
- A live-provider acceptance/evaluation suite for model quality, source correctness, adversarial search content or prompt injection. CI uses deterministic fixtures and does not validate live LLM/Tavily behavior.
- Complete per-model-call token/cost/latency tracing, operator cancellation/retry controls or per-tenant queue concurrency policies.

### 3.4 Marketing operations

**Implemented**
- Institution-scoped prospect CRM and prospect creation.
- Prospect programme interests, source and lifecycle stage.
- Purpose/channel-specific consent history with append-only changes.
- Dynamic audience segments and preview counts.
- Campaign draft creation and AI-assisted email content generation.
- Campaign audience snapshot and suppression reasons.
- Independent campaign approval workflow.
- Consent recheck at simulated delivery time.
- Idempotent synthetic delivery and engagement events.
- Event-derived campaign metrics and rates.
- Unsubscribe engagement records a marketing consent revocation.

**Simulated**
- Delivery creates stored synthetic SENT/DELIVERED-style events. It does not invoke SMTP, an email API, SMS or a social provider.
- Metrics describe stored prototype events; they are not provider-confirmed deliverability or causal campaign lift.

**Not delivered**
- Live outbound email/SMS/social delivery, provider webhooks, campaign scheduling, advertising account management, ad spend, billing or real marketing attribution.

### 3.5 Student engagement

**Implemented**
- Public conversation start for the fictional Northstar institution.
- Random student session token; the server stores the token hash rather than the raw token.
- Persisted conversations and message history.
- Staff knowledge-source ingestion from pasted text.
- Text chunking and provider/model provenance for embeddings.
- Hybrid lexical and cosine-similarity retrieval over a small PostgreSQL-backed corpus.
- Citation allow-list validation against retrieved source chunks.
- Unsupported-question fallback rather than fabricating a source-backed answer.
- Explicit student counsellor inquiry capture.
- Normalized-email prospect reuse and inquiry deduplication within a conversation.
- Counselor escalation queue with claim and resolution operations.

**Boundary**
- Ingestion is pasted text; URL crawling is disabled.
- Embedding vectors are stored with PostgreSQL JSON data and searched in application code. This is suitable for a small demo corpus, not a large university knowledge platform.
- Public chat throttling is process-local, not a distributed rate limiter.
- The student chat page targets the seeded Northstar institution.

### 3.6 Admissions operations

**Implemented**
- Applications created from student inquiries and open programme offerings.
- Requirements copied into application checklist snapshots.
- Application lifecycle and duplicate-active-application checks.
- Private PDF/plain-text upload with type/signature checks, size limit, safe generated storage key and SHA-256 checksum.
- Tenant-scoped staff download route; no public document URLs.
- Document metadata in PostgreSQL and bytes in a private local or S3-compatible storage adapter.
- Text-layer extraction and persisted versioned advisory extraction results.
- Human checklist verification or reasoned waiver.
- Reviewer assignment, AI-assisted reviewer briefing, human notes and completed-review gate.
- Staff-attributed admission decision with type, rationale and reference.

**Advisory**
- Extraction and reviewer briefing can assist staff. They do not verify document authenticity, academic eligibility or admission readiness.

**Boundary**
- PDF and UTF-8 text only, maximum 10 MB.
- PDF extraction reads the text layer. It does not OCR scanned documents or images.
- The CI storage verifier exercises the S3-compatible request-signing adapter against a local test server; it does not certify a real cloud bucket configuration.

### 3.7 Enrollment, yield and analytics

**Implemented**
- A human ACCEPTED admissions decision creates an OFFERED enrollment and yield tasks.
- Staff-recorded offer acceptance with a reference.
- Deposit obligation configuration using amount, currency and due date.
- Staff-recorded deposit amount and external payment reference; exact configured amount is checked.
- Yield task completion and reasoned waiver.
- Required-task gate before final staff confirmation.
- Enrollment confirmation updates related application/prospect lifecycle state.
- In-app DUE_SOON, DUE_TODAY and OVERDUE reminder records.
- Reminder acknowledgement/dismissal and stale pending reminder handling.
- Worker reminder refresh at startup and hourly through a repeatable BullMQ job.
- Funnel and conversion rates derived from persisted institution-scoped records.
- Campaign conversion counts use explicit CONVERTED campaign events.

**Simulated / externally asserted**
- A deposit record is a staff assertion that an external payment was verified. EDMO does not charge a student, hold funds, issue an invoice or reconcile a bank/payment-provider feed.
- Reminders appear in the application only. No email, SMS, WhatsApp or push notification is sent.

**Boundary**
- Campaign conversion events are attribution inputs, not proof that a campaign caused enrollment lift.
- Analytics are current-record funnel snapshots, not cohort-retention or predictive enrollment analytics.

## 4. Delivery status by milestone

| Milestone | Focus | Prototype status |
|---|---|---|
| 1 | Repository, runtime and local infrastructure foundation | Implemented |
| 2 | University domain and persistence | Implemented |
| 3 | Supervised agent execution | Implemented with supervised Marketing Research and Admissions Review workflows; external research and approval-gated domain writes are bounded |
| 4 | Marketing operations | Implemented; delivery simulated |
| 5 | Student engagement | Implemented; small corpus and pasted-text ingestion |
| 6 | Admissions operations | Implemented; extraction advisory, human review/decision |
| 7 | Enrollment and analytics | Implemented; staff-recorded deposit and in-app reminders |
| 8 | Authentication, audit and operational hardening | Implemented as a prototype baseline; production controls remain |

CI contains a dedicated verifier for each of the eight milestone areas, plus Prisma validation, idempotent seed verification, type-check and production build.

## 5. Explicitly out of scope for this delivery

- Live deployment, tenant onboarding and institutional configuration management.
- SIS/CRM/LMS integrations (including Slate, Salesforce and similar products).
- Live email, SMS, WhatsApp, social, push or telephony integrations.
- Payment gateway, bank feed, invoicing, refund or reconciliation integration.
- OCR, handwriting recognition, scanned-image processing or document authenticity checks.
- Autonomous admissions, scholarship, financial-aid or eligibility decisions.
- General multi-agent orchestration across all departments; the implemented scope is two supervised workflows.
- URL crawling, full knowledge lifecycle, large-scale vector database or retrieval evaluation suite.
- Enterprise SSO/MFA, advanced account recovery and production security operations.
- Production observability, service-level objectives, load testing, disaster recovery and penetration testing.
- Legal/compliance certification or use of real student education records.

## 6. Prototype acceptance statement

The delivery is considered complete for its stated prototype scope when a developer can start the local stack, seed Northstar, exercise the documented workflows and run the CI verifiers successfully. That acceptance statement is intentionally narrower than production readiness.

Any presentation or evaluation of EDMO should use the terms **prototype**, **simulated**, **advisory** and **human-authorized** where applicable. Do not present illustrative data as institutional outcomes or simulated events as external delivery.
