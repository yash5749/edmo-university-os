# Milestone 3: Agent Execution Engine

## Scope

This milestone implements one supervised marketing workflow end-to-end. A staff member submits a natural-language objective. The planner receives institution-scoped academic, cycle and audience context and returns a structured plan. A fixed registry validates each planned task. Read tools execute and are audited. A proposed campaign draft interrupts the graph until a different authorized reviewer approves or rejects it. Only approval permits the campaign draft tool to run.

No email, SMS or social messages are sent. Scheduling, audience delivery, ad spend and admissions decisions are out of scope.

## Runtime responsibilities

- **NestJS API:** validates local membership context, creates runs idempotently, exposes status/audit, and records reviewer decisions.
- **BullMQ:** transports start/resume jobs and retries delivery.
- **LangGraph.js:** plans, executes read tasks, interrupts for approval, resumes and finalizes.
- **PostgresSaver:** persists graph checkpoints in PostgreSQL, keyed by AgentRun UUID.
- **Prisma domain models:** durable run/task/tool/approval audit records.
- **AiProvider:** deterministic mock by default, or an OpenAI-compatible HTTP adapter.

## Registered tools

| Tool | Capability | Approval |
|---|---|---|
| \`university.list_programs\` | Read active programmes for the current institution | No |
| \`university.list_open_admission_cycles\` | Read open cycles for the current institution | No |
| \`marketing.create_campaign_draft\` | Create a campaign with status \`DRAFT\` | Required |

The planner cannot add tools. Inputs are independently checked against a hard-coded allow-list, campaign types/channels, and the current institution's audience segment IDs. No SQL tool exists.

## API development context

Local prototype requests use \`x-institution-id\` and \`x-membership-id\`; run creation also requires \`Idempotency-Key\`. The API resolves these identifiers to an active membership and verifies the required role. Production mode rejects header-based agent requests. A real authenticated principal/session integration is required before deployment.

## Local end-to-end verification

After installing dependencies, applying migrations and seeding Northstar University:

~~~bash
npm run verify:agent-run --workspace @edmo/worker
~~~

The script creates a disposable run, verifies the approval pause, records a separate reviewer's approval, resumes the graph, checks audited tools and confirms that exactly a campaign draft (and no message) is created. It then removes its campaign, run and LangGraph checkpoint thread.

## Known limitations

- Supervised autonomy only.
- One marketing planning path, not a general multi-department planner.
- Mock and OpenAI-compatible providers only.
- No sending, scheduling, payments, admissions decisions or student-record write tools.
- No production authentication integration, approval UI or rate limiting yet.
