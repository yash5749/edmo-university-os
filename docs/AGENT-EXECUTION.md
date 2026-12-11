# Supervised Agent Execution

**Implemented workflow:** one supervised marketing-planning path  
**Runtime:** NestJS API + BullMQ + LangGraph.js + PostgreSQL checkpointing  
**Status date:** 11 December 2026

## 1. Scope

A staff member submits a natural-language objective. The planner receives institution-scoped academic, cycle and audience context and returns a structured plan. The plan is validated against a fixed schema and tool allow-list. Read tools execute and are audited. A proposed campaign draft pauses for a different authorized reviewer. Only approval permits the draft tool to run.

This is not a general multi-department autonomous system. The current graph supports at most one approval-gated write per run, and that write only creates a campaign with DRAFT status.

## 2. Runtime responsibilities

| Component | Responsibility |
|---|---|
| NestJS API | Validates staff context, creates runs idempotently, exposes run status/tool audit and records reviewer decisions |
| BullMQ | Transports start/resume jobs and delivery retries |
| LangGraph.js | Plans tasks, executes reads, interrupts for approval, resumes and finalizes |
| PostgresSaver | Persists graph checkpoints in PostgreSQL using AgentRun ID as thread ID |
| Prisma domain models | Store AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest |
| AiProvider | Deterministic mock by default or OpenAI-compatible HTTP provider |

BullMQ is job transport. PostgreSQL stores both application-level agent audit records and LangGraph checkpoints.

## 3. Registered tools

| Tool | Capability | Approval |
|---|---|---|
| university.list_programs | Read active programmes for the current institution | No |
| university.list_open_admission_cycles | Read open cycles for the current institution | No |
| marketing.create_campaign_draft | Create a campaign with DRAFT status | Required |

The planner cannot add tools. Tool name, arguments, campaign type/channel and audience segment IDs are validated independently of model output. There is no SQL, shell, arbitrary URL, sending, scheduling, ad-spend, payment or admissions-decision tool.

## 4. Execution lifecycle

1. A staff member submits an objective with an Idempotency-Key.
2. The API persists an AgentRun and dispatches a BullMQ start job.
3. The worker invokes the LangGraph graph using AgentRun ID as the checkpoint thread ID.
4. The selected AiProvider returns a structured task plan.
5. The graph validates every task against the fixed tool registry.
6. Institution-scoped programme/cycle read tools execute and are audited.
7. The graph persists an approval request and interrupts before the campaign draft write.
8. A different authorized staff member approves or rejects.
9. The API persists the review decision and dispatches a resume job.
10. On approval, the campaign draft tool executes through the domain service; on rejection, the write is skipped.
11. Task, tool-call, approval and run state are persisted.

## 5. API surface

All endpoints use the /api prefix and staff context.

| Method | Route | Purpose |
|---|---|---|
| POST | /api/agent-runs | Create a supervised run; requires Idempotency-Key |
| GET | /api/agent-runs | List institution-scoped runs |
| GET | /api/agent-runs/:runId | Read run state and audit details |
| POST | /api/agent-runs/:runId/approval | Approve/reject the pending request |

CreateAgentRunDto accepts a 20–1500 character objective and only SUPERVISED autonomy. ReviewAgentApprovalDto accepts APPROVE or REJECT, with an optional reason up to 500 characters.

## 6. Authorization rules

- Agent routes use staff institution and membership context.
- Development tenant headers are supported only outside production.
- Production requires a valid staff session cookie and active membership.
- The service validates the acting membership and role.
- The requester cannot review their own approval.
- The campaign draft tool rechecks the persisted approved request before writing.
- Tool calls use deterministic idempotency keys derived from run ID, task sequence and tool name.

## 7. AI provider behavior

packages/ai-provider exposes one AiProvider boundary. The environment selects:
- mock — deterministic local provider, no API key;
- openai-compatible — chat-completions and embeddings endpoint using AI_API_KEY, AI_MODEL and optional AI_BASE_URL.

GEMINI_API_KEY and ANTHROPIC_API_KEY placeholders in .env.example are not selectable adapters in the current implementation.

## 8. Verification

After PostgreSQL/Redis are running, migrations are applied and the Northstar seed exists:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

The verifier creates approved and rejected run paths. It checks the independent-reviewer constraint, approval pause/resume, tool-call audit state, successful draft creation on approval and absence of a campaign write/message creation on rejection.

## 9. Known limitations

- One constrained marketing workflow, not a general planner or multi-agent workforce.
- One approval-gated write per run.
- No tool registry administration UI.
- No dedicated agent-run operations console in the current web routes; the run lifecycle is exposed through the API.
- No sends, schedules, payments, admissions decisions or unrestricted tool access.
- No production job observability/replay console, per-tenant concurrency policy or load evaluation.
