# Prototype Scope and Delivery Statement

**Status date:** 11 December 2026  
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
- One end-to-end supervised marketing research and campaign-planning workflow.
- Provider-neutral LLM boundary; live runs require the OpenAI-compatible provider and are rejected in deterministic mock mode.
- Structured research plan selecting an institution-owned academic programme and existing audience segment.
- Two to four initial external higher-education market search queries through the Tavily Search API.
- Institution-scoped read tools for programmes and open admission cycles.
- Aggregate CRM audience analysis including lifecycle/source/country/programme-interest breakdowns and latest email-marketing consent eligibility; no prospect contact details are sent to the model.
- Research observation/reflection step; model may request up to two bounded follow-up searches when evidence coverage is insufficient.
- Strategy synthesis with source-backed findings, validated citations, campaign metadata and a generated email subject/body.
- Persisted AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest records, BullMQ start/resume jobs and LangGraph PostgreSQL checkpoints.
- Independent reviewer rule: the requester cannot approve their own campaign proposal.
- Atomic approval-gated write that creates the campaign and primary email message as DRAFT.

**Required configuration**
- AI_PROVIDER=openai-compatible, AI_API_KEY (or OPENAI_API_KEY), AI_MODEL, and optional AI_BASE_URL.
- TAVILY_API_KEY for external market search.
- The default .env.example remains AI_PROVIDER=mock; live agent runs fail clearly until real provider credentials are configured. The CI verifier uses deterministic fixtures and does not claim live research.

**Simulated / constrained**
- Search sources and generated analysis are research inputs for staff; the prototype does not independently verify source claims or institutional policy.
- Campaign and email records are draft-only. No email is scheduled or delivered.
- Research reflection permits one bounded follow-up pass with at most two extra queries.

**Not delivered**
- A general-purpose multi-agent workforce for every university department.
- Separate deployed agents for the five conceptual domains.
- Arbitrary tools, unrestricted browser/URL access, SQL, shell, campaign sending, scheduling, ad spend, payment tools or admissions-decision tools.
- Live campaign analytics or external provider delivery confirmation.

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
| 3 | Supervised agent execution | Implemented with one constrained marketing workflow |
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
- General multi-agent orchestration across all departments.
- URL crawling, full knowledge lifecycle, large-scale vector database or retrieval evaluation suite.
- Enterprise SSO/MFA, advanced account recovery and production security operations.
- Production observability, service-level objectives, load testing, disaster recovery and penetration testing.
- Legal/compliance certification or use of real student education records.

## 6. Prototype acceptance statement

The delivery is considered complete for its stated prototype scope when a developer can start the local stack, seed Northstar, exercise the documented workflows and run the CI verifiers successfully. That acceptance statement is intentionally narrower than production readiness.

Any presentation or evaluation of EDMO should use the terms **prototype**, **simulated**, **advisory** and **human-authorized** where applicable. Do not present illustrative data as institutional outcomes or simulated events as external delivery.
