# Supervised Agentic Workflows

**Implemented workflows:** Marketing Research Copilot and Admissions Review Copilot  
**Runtime:** NestJS API + BullMQ + LangGraph.js + PostgreSQL checkpointing  
**External research:** Tavily Search API (marketing workflow only)

## 1. Scope

EDMO contains two task-specific, supervised agent workflows.

### Marketing Research Copilot

A marketing manager submits a natural-language objective from the Marketing workspace. The agent plans focused US higher-education market queries, reads the institution's programmes and open admission cycles, analyses an existing CRM audience segment using aggregated data, and executes external searches.

After observing tool results, the model reviews evidence coverage and may request up to two bounded follow-up searches. It then synthesizes a campaign strategy, source-backed findings, a selected audience segment and an email draft. The graph persists the proposal and pauses for an independent authorized reviewer. Approval permits one write: persist the campaign and email as DRAFT in one database transaction. No email is scheduled or sent.

### Admissions Review Copilot

An admissions officer, admissions reviewer or institution administrator submits an objective from the Admissions workspace. The agent selects an eligible application from the institution's active review queue, reads a privacy-filtered application packet, and prepares an evidence-completeness briefing. The briefing identifies required checklist gaps, uploaded-but-unverified documents, extraction uncertainty and procedural next steps.

A different authorized admissions staff member must approve before the advisory briefing is saved to the active ApplicationReview record. The workflow does not change application status, checklist status, document status, reviewer decision or admission decision.

These are two bounded workflows, not five separately deployed autonomous agents and not a general autonomous university workforce.

## 2. Runtime responsibilities

| Component | Responsibility |
|---|---|
| Marketing workspace | Accepts marketing objective; displays research tasks, cited findings, strategy, email proposal and approval state |
| Admissions workspace | Accepts admissions objective; displays queue/application tasks, evidence readiness, reviewer briefing and approval state |
| NestJS API | Validates staff context, department roles, workflow type and idempotency; exposes run state and records reviewer decisions |
| BullMQ | Transports start/resume jobs and retryable worker execution |
| LangGraph.js | Maintains workflow-specific plans, tool execution, observations, approval interrupts and resume |
| PostgresSaver | Persists graph checkpoints in PostgreSQL using AgentRun ID as thread ID |
| Prisma domain models | Store AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest |
| AiProvider | OpenAI-compatible chat completions for live agent runs; deterministic mock remains available for other prototype workflows |
| MarketSearchProvider | Tavily Search API adapter used by the marketing workflow |

BullMQ is job transport. PostgreSQL stores business state, tool audit records, proposals and graph checkpoints. AgentRun.workflowType explicitly selects MARKETING_RESEARCH or ADMISSIONS_REVIEW.

## 3. Marketing tools

| Tool | Capability | Approval |
|---|---|---|
| university.list_programs | Read active programmes for the current institution | No |
| university.list_open_admission_cycles | Read open admission cycles for the current institution | No |
| market.search_web | Search external higher-education market information and return source URLs, snippets and retrieval metadata | No; read-only external lookup |
| marketing.analyze_audience | Return segment size, lifecycle/source/country/programme-interest breakdowns and aggregate email-consent eligibility; no prospect PII is passed to the model | No |
| marketing.create_campaign_draft | Create one campaign and its primary email message as DRAFT | Required |

The marketing graph plans two to four initial research queries, observes results, and can request at most two follow-up searches during one bounded reflection pass. The proposal must cite exact URLs returned by the search adapter.

## 4. Admissions tools

| Tool | Capability | Approval |
|---|---|---|
| admissions.list_review_queue | Read institution-scoped applications with active reviews and no existing reviewer summary | No |
| admissions.get_application_packet | Read programme/intake, checklist status, document type/status and extraction metadata for one selected application | No |
| admissions.save_reviewer_briefing | Save an advisory summary to the selected active ApplicationReview.reviewerSummary field | Required |

The admissions tools do not expose applicant names, email addresses, phone numbers, document file names, file bytes or extracted personal values to the model. The final write updates only reviewerSummary when the field is still empty and the review is still QUEUED or IN_PROGRESS. It does not alter checklist items, document states, application status, reviewer notes or decisions.

## 5. Execution lifecycle

### Marketing

1. A marketing manager submits a 20–1500 character objective with an Idempotency-Key.
2. The API validates the active institution membership and persists a MARKETING_RESEARCH AgentRun.
3. BullMQ dispatches a start job; the worker selects the marketing LangGraph using the persisted workflow type.
4. The LLM selects a valid institution programme and audience segment and produces two to four market queries.
5. The graph executes programme, admission-cycle, CRM audience and external market-search tools.
6. The model observes results and may request up to two follow-up searches.
7. The model synthesizes strategy, source-backed findings, email content and campaign metadata.
8. The graph pauses for an independent reviewer.
9. Approval resumes the graph and atomically creates the campaign and email as DRAFT; rejection skips the write.

### Admissions

1. An admissions officer, admissions reviewer or institution administrator submits a 20–1500 character objective with an Idempotency-Key.
2. The API validates the active institution membership and persists an ADMISSIONS_REVIEW AgentRun.
3. BullMQ dispatches a start job; the worker selects the admissions LangGraph using the persisted workflow type.
4. The LLM selects an application/review pair from the eligible institution review queue.
5. The graph executes the queue and sanitized application-packet read tools.
6. The LLM prepares an evidence-completeness briefing. A deterministic classification distinguishes missing evidence, manual document inspection and ready-for-human-review states.
7. The graph pauses for a different authorized admissions staff member.
8. Approval resumes the graph and saves the advisory summary to the active review record; rejection leaves the review record unchanged.

The admissions workflow does not decide whether a student should be accepted, rejected, waitlisted or deferred. An authorized staff member remains responsible for document verification, checklist changes, review completion and the admission decision.

## 6. API surface

All endpoints use the /api prefix and staff context.

| Method | Route | Purpose |
|---|---|---|
| POST | /api/agent-runs | Create a supervised run; requires Idempotency-Key and accepts workflowType |
| GET | /api/agent-runs | List institution-scoped runs |
| GET | /api/agent-runs/:runId | Read run type, state, tasks, tool calls, proposal and approval |
| POST | /api/agent-runs/:runId/approval | Approve/reject a pending proposal |

CreateAgentRunDto accepts a 20–1500 character objective, workflowType MARKETING_RESEARCH or ADMISSIONS_REVIEW, and only SUPERVISED autonomy. ReviewAgentApprovalDto accepts APPROVE or REJECT, with an optional reason up to 500 characters.

Role policies are workflow-specific:
- Marketing: INSTITUTION_ADMIN and MARKETING_MANAGER may create/review.
- Admissions: INSTITUTION_ADMIN, ADMISSIONS_OFFICER and ADMISSIONS_REVIEWER may create/review.
- In both workflows, the requester cannot approve their own action; the backend compares user IDs.

## 7. Provider configuration

Both live agent workflows require an OpenAI-compatible LLM provider in the worker environment:

~~~env
AI_PROVIDER=openai-compatible
AI_API_KEY=your_model_api_key
AI_MODEL=your_supported_chat_model
AI_BASE_URL=https://api.openai.com/v1
~~~

The configured chat endpoint must support chat completions with JSON response mode.

The Marketing Research Copilot additionally requires:

~~~env
TAVILY_API_KEY=your_tavily_api_key
~~~

The admissions workflow does not require Tavily because it uses institution-scoped application data only.

The graphs deliberately reject AI_PROVIDER=mock for live agent runs so deterministic fixture output is not misrepresented as model reasoning. The CI verifiers inject deterministic test doubles and never claim to perform live research or live LLM calls.

## 8. Verification

After PostgreSQL/Redis are running, migrations are applied and the Northstar seed exists:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
npm run verify:admissions-agent --workspace @edmo/worker
~~~

The marketing verifier checks initial research, model-requested follow-up, source-backed proposal persistence, approval pause/resume, campaign + email draft creation and rejection blocking.

The admissions verifier creates synthetic test applications and checks queue selection, privacy-filtered packet access, deterministic evidence readiness, advisory briefing persistence after independent approval, rejection blocking, and invariants that application status/checklist/decision records remain unchanged.

These verifiers use deterministic fixtures. A separate run with configured credentials is required to validate live vendor connectivity and output quality.

## 9. Known limitations

- Two supervised, task-specific workflows; not separate autonomous agents for every university department.
- Marketing has one bounded follow-up research pass with at most two extra queries.
- Tavily search quality depends on the returned sources and configured account. Staff must review the evidence.
- Admissions briefings are advisory and based on checklist/document metadata. The prototype does not inspect document bytes in the agent graph, verify authenticity, infer academic merit or decide admission.
- The prototype does not independently verify external source claims or university policy.
- No live email/SMS/social delivery, campaign scheduling, ad-account integration, ad spend or campaign attribution provider.
- No payment, scholarship or admissions-decision tool.
- No production job observability/replay console, per-tenant concurrency policy, research evaluation suite or load evaluation.
- No arbitrary browser, URL fetch, SQL, shell or generic tool execution.
