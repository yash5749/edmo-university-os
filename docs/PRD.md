# Product Requirements Document

**Product:** EDMO University OS  
**Document status:** Prototype requirements and delivery assessment  
**Status date:** 12 December 2026

## 1. Product definition

EDMO University OS is an independent prototype of a supervised operations platform for university recruitment, student engagement, admissions and enrollment follow-through.

The product thesis is that a university should be able to coordinate representative student-lifecycle workflows over a shared, institution-scoped data model while preserving human authority over consequential decisions and real-world side effects.

The prototype is not a complete Student Information System (SIS), CRM, admissions platform, payment system or enterprise integration product. It demonstrates selected workflows and their control boundaries.

## 2. Problem statement

University recruitment and admissions work commonly crosses prospect management, communications, policy questions, document collection, application review and enrollment follow-up. When each activity is disconnected, staff lose context and repeat work. Introducing AI without strict boundaries can create a second problem: unsupported claims or unauthorized changes to important student records.

EDMO explores a unified workflow model where:
- institution-owned records are scoped and persisted centrally;
- deterministic domain services enforce state transitions and permissions;
- AI can retrieve, draft or summarize within a fixed capability boundary;
- actions with material impact require explicit staff authorization;
- simulated outcomes are distinguishable from real external side effects.

## 3. Target users

- University operations administrators
- Marketing and recruitment managers
- Admissions counselors and application reviewers
- Enrollment managers and student-success staff
- Prospective students using an information and inquiry experience

## 4. Prototype assumptions

- Northstar University is a fictional demonstration institution.
- The seed models a synthetic Fall 2027 admission cycle and undergraduate programme offerings.
- Only synthetic student/prospect data is used.
- Marketing email delivery is simulated.
- Deposit records represent staff-entered references to externally verified payments; EDMO itself does not process funds.
- AI extraction and reviewer briefings are advisory.
- Admissions decisions and final enrollment confirmation are attributed to authorized staff.
- General prototype AI features default to deterministic mock mode; an OpenAI-compatible adapter is also available. Both live agent workflows reject mock mode and require real OpenAI-compatible credentials; Marketing additionally requires Tavily.

## 5. Requirements and delivery status

### 5.1 University domain and identity

**Requirement**
- Represent institutions, users, institution-specific memberships and roles.
- Represent programmes, admission cycles and cycle-specific offerings.
- Scope domain records to an institution.
- Authenticate staff and derive the active institution context from membership.

**Delivered**
- Global user identity plus institution membership.
- Institution-scoped programme/prospect/marketing/application/enrollment/engagement/agent records and compound tenant relationships.
- Staff sign-in, membership selection, revocable server sessions and role checks.
- Development header context outside production; production rejects caller-supplied tenant headers.

**Open requirements**
- Enterprise SSO/MFA, account recovery, institutional onboarding and administration.

### 5.2 Agent operations

**Requirement**
- Convert marketing and admissions staff objectives into structured, department-specific plans.
- Research external US higher-education market and competitor positioning for marketing.
- Read university programme/admission data and analyse the institution's existing marketing audience.
- Observe tool results and request bounded follow-up research when evidence coverage is insufficient.
- Synthesize source-backed marketing strategy and campaign/email drafts.
- Inspect admissions review queues and privacy-filtered application evidence metadata.
- Prepare advisory evidence-completeness briefings without making admission decisions.
- Restrict execution to approved tools, persist state, and pause writes for an independent reviewer.

**Delivered**
- Two workflow-specific supervised LangGraph graphs selected by persisted AgentRun.workflowType: MARKETING_RESEARCH and ADMISSIONS_REVIEW.
- Live OpenAI-compatible LLM adapter for planning and synthesis; mock mode is rejected for live agent runs.
- Marketing: Tavily-backed external search, institution-scoped programme/admission-cycle reads, aggregate audience/consent analysis, bounded evidence reflection, source-backed findings and campaign/email draft proposal.
- Admissions: review-queue selection, privacy-filtered application packet reads, deterministic evidence-readiness classification and advisory reviewer briefing.
- Marketing and Admissions Copilot prompt interfaces, execution timelines, persistent run history, proposal display and approval controls in their respective workspaces.
- Persisted AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest records, BullMQ start/resume jobs and PostgreSQL graph checkpoints.
- Workflow-specific role validation and independent requester/reviewer enforcement.
- Marketing approval atomically creates campaign + email message as DRAFT. Admissions approval saves reviewerSummary only; checklist, application status and decision records remain unchanged.

**Open requirements**
- Broad orchestration across every university department, more specialized domain workflows, tool-policy administration and production operational controls.
- Live-provider quality evaluation, prompt-injection testing, persisted model-call telemetry and operational run recovery controls.
- Marketing live research requires AI provider and Tavily credentials; admissions live briefings require an AI provider. CI verifies both graphs with deterministic fixtures rather than live vendor calls.

### 5.3 Marketing operations

**Requirement**
- Manage prospects and permitted audience segments.
- Track channel- and purpose-specific consent.
- Draft campaign content and require independent review.
- Resolve audience eligibility and report campaign events.

**Delivered**
- Prospect CRM, segments, campaign drafts, AI-assisted email content, audience preview/suppression, approval workflow, simulated delivery, engagement events and persisted metrics.
- Consent is rechecked at simulated delivery; unsubscribe engagement records a revocation.

**Open requirements**
- Real external delivery, provider webhooks, campaign scheduler, ad spend, advertising account operations and causal campaign measurement.

### 5.4 Student engagement

**Requirement**
- Answer prospective-student questions using approved institutional information.
- Show sources for grounded answers.
- Capture inquiries and escalate cases to staff.

**Delivered**
- Public chat session, persisted conversation, pasted-text knowledge ingestion, text chunking, provider-tagged embeddings, hybrid retrieval, citation allow-list validation, unsupported-question fallback, inquiry capture and counselor escalation.

**Open requirements**
- URL crawling, robust large-corpus vector search, distributed throttling, live student identity and external contact-center integration.

### 5.5 Admissions

**Requirement**
- Create applications from prospects/inquiries.
- Track required evidence.
- Support document processing and reviewer handoff.
- Require a human decision.

**Delivered**
- Application creation from inquiry/open offering, checklist requirement snapshots, private upload/download, advisory text extraction, checklist verification/waiver, reviewer briefing, review assignment/completion and staff-attributed decision history.

**Open requirements**
- OCR, scanned-image processing, verification of document authenticity, external application portal integration and autonomous decisions (intentionally excluded).

### 5.6 Enrollment and yield

**Requirement**
- Create a post-admission enrollment record.
- Track offer/deposit/task progress.
- Surface due and overdue follow-ups.
- Report funnel progression.

**Delivered**
- ACCEPTED human decision creates OFFERED enrollment and yield tasks.
- Staff-recorded offer acceptance and external payment reference.
- Exact configured amount check, task completion/waiver gate and staff confirmation.
- In-app reminders and record-derived funnel metrics.

**Open requirements**
- Payment gateway, invoicing, bank reconciliation, student self-service payment and outbound reminders.

## 6. Non-functional requirements

| Requirement | Prototype approach | Remaining work |
|---|---|---|
| Tenant isolation | institutionId scoping and compound relationships; service-level membership checks | independent security review and isolation testing |
| Role-based access | role checks in domain services and staff guard | fine-grained policy configuration and operational role lifecycle |
| Durable background work | BullMQ jobs plus PostgreSQL business records and LangGraph checkpoints | production queue operations, alerting and recovery playbooks |
| AI vendor boundary | AiProvider interface, mock and OpenAI-compatible adapters | provider reliability, cost controls and production governance |
| Auditability | tool-call records, admission decisions, auth sessions and staff route audit metadata | formal export, retention, tamper-evidence and review process |
| Private documents | local/S3 adapter; private metadata and generated storage keys | live bucket policy, encryption/retention verification and disaster recovery |
| Data safety | synthetic Northstar data and explicit prototype warnings | institutional privacy/security review before real data |

## 7. Success criteria and current result

| Criterion | Current result |
|---|---|
| Marketing objective drives external market research, observes evidence, requests bounded follow-up and synthesizes a cited proposal | Implemented and CI-verified with deterministic provider/search fixtures; live calls require credentials |
| Supervised marketing proposal pauses before a write and resumes after an independent approval, creating campaign and email DRAFT records | Implemented and CI-verified |
| Admissions objective selects an eligible application review, reads a privacy-filtered packet, produces a deterministic evidence-readiness classification and advisory briefing, and pauses before saving reviewerSummary | Implemented and CI-verified with deterministic AI fixtures; live LLM quality requires separate acceptance testing |
| Admissions approval saves only reviewerSummary; rejection leaves the review summary unchanged and both paths preserve application status, checklist and admission-decision records | Implemented and CI-verified |
| Approved campaign can be simulated and event metrics reconcile to stored data | Implemented and CI-verified |
| Student can ask a question and receive a validated source citation or uncertainty fallback | Implemented and CI-verified |
| Student inquiry can be captured and routed to a counselor queue | Implemented and CI-verified |
| Applicant document can be stored privately and processed as advisory evidence | Implemented and CI-verified |
| Staff can verify checklist items, complete review and record a human decision | Implemented and CI-verified |
| Human acceptance creates an enrollment record and required yield tasks gate final confirmation | Implemented and CI-verified |
| Reminder worker classifies due dates without duplicate reminders or reopening acknowledged reminders | Implemented and CI-verified |
| Staff session context is revocable and tenant headers cannot select production tenant scope | Implemented and CI-verified |

These criteria establish functional prototype coverage, not production service-level objectives.

## 8. Out of scope

- Production ad spend or advertising account management.
- Live bulk email, SMS, WhatsApp, push or social delivery.
- Full SIS/CRM/LMS integrations.
- Autonomous admission, financial-aid or scholarship decisions.
- Payment processing, invoicing or bank reconciliation.
- OCR, handwriting recognition or authenticity verification.
- Production use with real education records.
- Regulatory compliance certification.

## 9. Product principles

1. **Human decisions remain human.** The system records and routes decisions; it does not decide who should be admitted.
2. **AI output is not evidence by itself.** Extraction and summaries are advisory until staff review.
3. **Consent is specific.** A missing or unrelated consent record must not be treated as permission to market.
4. **Tenant scope is a domain boundary.** Institution identity is not merely a frontend filter.
5. **Prototype claims are explicit.** Simulated delivery, staff-recorded payment assertions and sample metrics must be labelled accurately.
