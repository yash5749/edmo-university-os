# Product Requirements Document

## Product

**EDMO University OS** is an independent prototype of an agentic operations platform for university marketing, admissions and enrollment teams.

## Problem statement

University recruitment and admissions operations span disconnected systems, repetitive communications, manual document handling and handoffs between marketing, admissions and enrollment teams. Staff need a consistent view of the student lifecycle and a controlled way to automate routine work without delegating consequential institutional decisions to an LLM.

## Objective

Demonstrate how a central orchestrator and specialized agents can coordinate representative workflows across the student lifecycle, using shared institutional data, deterministic business services and human approvals.

## Target users

- Marketing directors and recruitment managers
- Admissions counselors and application reviewers
- Enrollment and student-success teams
- University operations administrators

## Prototype assumptions

- One configurable demonstration institution.
- One undergraduate admission cycle (Fall 2027) initially.
- Fictional seed records only; no real student data.
- Communication delivery and external integrations are simulated or adapter-based.
- University policy content is supplied as approved demo knowledge documents.

## Functional scope

### Marketing operations
- Market and program research summaries with sources.
- Prospect segments based on explicit, permitted attributes.
- Campaign objectives, schedules and content drafts.
- Consent-aware audience resolution.
- Human approval before external campaign delivery.
- Campaign event recording and funnel analytics.

### Student engagement
- University-policy question answering using retrieval with citations.
- Inquiry capture and duplicate detection.
- Conversation history and counselor escalation.
- No invented deadlines, tuition, policies or admission requirements.

### Admissions operations
- Application lifecycle tracking.
- Document upload, classification and extraction.
- Required-document checklist and missing-item detection.
- Evidence-linked reviewer summaries.
- Human review and decision recording.
- No autonomous accept/reject decisions.

### Enrollment operations
- Outstanding-task detection.
- Approved reminders and follow-up tasks.
- Enrollment-stage and yield reporting.

### Agent operations
- Natural-language objective intake.
- Persisted execution plans and task dependencies.
- Specialized agent/tool registry.
- Task state, retries, cancellation and failure reporting.
- Approval requests and audit history.

## Non-functional requirements

- Institution-scoped data access from the first domain schema.
- Role-based authorization and least-privilege tool access.
- Durable task state and idempotent background processing.
- Structured logs and traceable agent tool calls.
- Runtime provider configuration; no LLM vendor lock-in in domain services.
- Typed request/response contracts and automated tests.
- No secrets or personal student data committed to the repository.

## Success criteria

1. Staff can request a marketing campaign and inspect the generated plan.
2. A campaign can be reviewed, approved and executed in simulation with events persisted.
3. A prospective student can ask a question and receive an answer grounded in approved university documents.
4. An inquiry can be recorded and progressed in the prospect CRM.
5. An applicant document can be processed into structured fields with evidence and review status.
6. A reviewer can resolve a task and record an authorized application decision.
7. An admitted student can receive a tracked enrollment task or approved reminder.
8. Dashboard metrics are derived from persisted records, not hardcoded claims.

## Out of scope for the first prototype

- Production ad spend or advertising account management.
- Full Salesforce, Slate, SIS or LMS integration.
- Real bulk email/SMS delivery.
- Autonomous admissions decisions or financial-aid awards.
- Production use with real student education records.
- Predictive admissions or protected-class inference.
