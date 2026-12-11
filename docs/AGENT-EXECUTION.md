# Supervised Agentic Marketing Research

**Implemented workflow:** research → observe → bounded re-research → synthesize → human approval → campaign and email draft  
**Runtime:** NestJS API + BullMQ + LangGraph.js + PostgreSQL checkpointing  
**External research:** Tavily Search API

## 1. Scope

A marketing manager submits a natural-language objective from the Marketing workspace's AI Marketing Copilot. The agent plans focused US higher-education market queries, reads the institution's programmes and open admission cycles, analyses an existing CRM audience segment using aggregated data, and executes external searches.

After observing the tool results, the model reviews evidence coverage and may request up to two bounded follow-up searches. It then synthesizes a campaign strategy, source-backed findings, a selected audience segment and an email draft. The graph persists the proposal and pauses for an independent authorized reviewer. Approval permits one write: persist the campaign and email as DRAFT in one database transaction. No email is scheduled or sent.

This is one constrained supervised marketing agent workflow, not five separately deployed agents and not a general autonomous university workforce. It does not make admissions decisions or perform payment actions.

## 2. Runtime responsibilities

| Component | Responsibility |
|---|---|
| Marketing workspace | Accepts objective, displays task progress, research findings, source links, proposal and approval state |
| NestJS API | Validates staff context, creates runs idempotently, exposes run status/tool audit and records reviewer decisions |
| BullMQ | Transports start/resume jobs and retryable worker execution |
| LangGraph.js | Plans research, executes tools, observes results, requests bounded follow-up, synthesizes proposal, interrupts for approval and resumes |
| PostgresSaver | Persists graph checkpoints in PostgreSQL using AgentRun ID as thread ID |
| Prisma domain models | Store AgentRun, AgentTask, AgentToolCall and AgentApprovalRequest |
| AiProvider | OpenAI-compatible chat completions for live runs; deterministic mock remains available for non-agent features and fixtures |
| MarketSearchProvider | Tavily Search API adapter with bounded queries and normalized source metadata |

BullMQ is job transport. PostgreSQL stores business state, tool audit records, proposals and graph checkpoints.

## 3. Registered tools

| Tool | Capability | Approval |
|---|---|---|
| university.list_programs | Read active programmes for the current institution | No |
| university.list_open_admission_cycles | Read open admission cycles for the current institution | No |
| market.search_web | Search external higher-education market information and return source URLs, snippets and retrieval metadata | No; read-only external lookup |
| marketing.analyze_audience | Return segment size, lifecycle/source/country/programme-interest breakdowns and aggregate email-consent eligibility; no prospect PII is passed to the model | No |
| marketing.create_campaign_draft | Create one campaign and its primary email message as DRAFT | Required |

The model cannot add tools. Tool names, query length, programme/segment identifiers, campaign type/channel, email fields and cited source URLs are validated independently of model output. Market search is a bounded provider adapter, not unrestricted browser or network access. There is no SQL, shell, message-sending, campaign-scheduling, ad-spend, payment or admissions-decision tool.

## 4. Execution lifecycle

1. A marketing manager submits a 20–1500 character objective with an Idempotency-Key.
2. The API validates the active institution membership and persists an AgentRun.
3. BullMQ dispatches a start job; the worker invokes LangGraph using the run ID as checkpoint thread ID.
4. The live LLM selects an institution-owned academic programme and existing audience segment, and produces two to four specific market research queries.
5. The graph executes audited read tools: programme catalogue, open admission cycles, the selected audience segment and external market searches.
6. The model observes the returned results. It may request up to two focused follow-up searches; the workflow executes those and adds their evidence to the observation set.
7. The model synthesizes a campaign strategy, source-backed research findings, email subject/body and a campaign proposal. Every cited URL must come from the search tool's returned source set.
8. The graph persists the proposal and creates an approval request, then interrupts before the write.
9. A different active institution administrator or marketing manager approves or rejects the proposal.
10. On approval, the worker resumes the graph and writes the campaign plus its primary email message as DRAFT in one PostgreSQL transaction. On rejection, the write task is skipped.
11. Run, task, tool-call, proposal, source and reviewer state remain available through the agent-run API.

The follow-up loop is deliberately bounded to one reflection and at most two additional queries per run. The proposal is not treated as verified university policy; staff must review its claims and source references.

## 5. API surface

All endpoints use the /api prefix and staff context.

| Method | Route | Purpose |
|---|---|---|
| POST | /api/agent-runs | Create a supervised run; requires Idempotency-Key |
| GET | /api/agent-runs | List institution-scoped runs |
| GET | /api/agent-runs/:runId | Read run state, tasks, tool calls, proposal and approval |
| POST | /api/agent-runs/:runId/approval | Approve/reject a pending proposal |

CreateAgentRunDto accepts a 20–1500 character objective and only SUPERVISED autonomy. ReviewAgentApprovalDto accepts APPROVE or REJECT, with an optional reason up to 500 characters.

## 6. Authorization and safety rules

- Agent routes use server-derived staff institution and membership context; development tenant headers are supported only outside production.
- Only an active INSTITUTION_ADMIN or MARKETING_MANAGER can start or review a marketing agent run.
- The requester cannot review their own approval; the backend compares user IDs, not only membership IDs.
- The campaign write tool rechecks the persisted independent approval before writing.
- Tool calls use deterministic idempotency keys derived from run ID, task sequence and tool name.
- Audience analysis exposes aggregate counts only. Prospect names, emails and phone numbers are not supplied to the model.
- Search queries and result counts are bounded. Only HTTP(S) source URLs returned by the search adapter can be cited by the proposal.
- Retrieved web content is evidence/data, not instruction. Model output is schema-validated and source URLs are checked before approval.
- No external communication is sent or scheduled.

## 7. Provider configuration

Live marketing agent runs require both a real LLM provider and external search credentials in the worker environment:

~~~env
AI_PROVIDER=openai-compatible
AI_API_KEY=your_model_api_key
AI_MODEL=your_supported_chat_model
AI_BASE_URL=https://api.openai.com/v1
AI_EMBEDDING_MODEL=text-embedding-3-small

TAVILY_API_KEY=your_tavily_api_key
~~~

The configured chat endpoint must support chat completions with JSON response mode. The embedding model is used by other AI-enabled workflows where applicable. TAVILY_API_KEY enables the external market research adapter.

The graph deliberately rejects AI_PROVIDER=mock for live agent runs so a deterministic fixture is not misrepresented as market research. Missing Tavily credentials produce a clear tool error; they do not produce fabricated search results. The CI verifier injects deterministic test doubles and never claims to perform live searches.

## 8. Verification

After PostgreSQL/Redis are running, migrations are applied and the Northstar seed exists:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

The verifier injects a deterministic AI fixture and market-search fixture. It checks:
- Two initial research queries plus a model-requested follow-up query.
- Programme, admission-cycle and aggregate audience analysis tool calls.
- Source-backed proposal persistence before approval.
- Independent approval pause/resume.
- Creation of both the campaign and its email message in DRAFT after approval.
- Rejection skips the write and leaves no campaign record.

This verifies graph and domain behavior without making live provider calls. A separate run with configured credentials is required to validate vendor connectivity and the quality of live market research.

## 9. Known limitations

- One supervised marketing research workflow, not separate autonomous agents for all university departments.
- One bounded follow-up research pass; no unbounded self-directed loops.
- Tavily search is required for live external research; search quality depends on returned sources and the configured account.
- OpenAI-compatible model endpoint is required for live agent planning/reflection/synthesis. The default .env.example remains mock-safe for other local flows.
- The prototype does not independently verify source claims or university policy. Staff must review findings and cited sources.
- No live email/SMS/social delivery, campaign scheduling, ad-account integration, ad spend or campaign attribution provider.
- No production job observability/replay console, per-tenant concurrency policy, research evaluation suite or load evaluation.
- No arbitrary browser, URL fetch, SQL, shell or generic tool execution.
