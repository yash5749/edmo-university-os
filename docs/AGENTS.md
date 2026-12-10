# Agent Responsibility and Authority Matrix

The prototype uses a central Enrollment Orchestrator and five specialized agents. An agent is a bounded worker with a goal, context, an allow-listed toolset, an output contract and a stop condition. It is not a privileged database user.

| Agent | Primary responsibility | Allowed work | Approval boundary |
|---|---|---|---|
| Growth Intelligence | Market and program insights | Research public sources, compare public program information, summarize sourced findings | Approval before publishing institutional claims |
| Marketing | Campaign planning and lead nurturing | Build segments from permitted data, draft content, analyze campaign events | Human approval before external sends or spend |
| Student Engagement | Prospective-student support | Answer from approved knowledge, collect inquiries, create counselor tasks | Escalate unsupported, sensitive or exceptional questions |
| Admissions Operations | Application administration | Check completeness, extract facts, validate format, prepare summaries | Humans resolve material discrepancies and make decisions |
| Enrollment Success | Admitted-student follow-through | Detect tasks, prepare reminders, track completion and report yield | Approval for external communications as configured |

## Autonomy levels

- **Copilot:** proposes or drafts; it does not mutate business state.
- **Supervised:** prepares an operation and pauses for a named human approval.
- **Bounded:** may execute low-risk, reversible operations within explicit policy and tenant scope.

## Tool rules

- No arbitrary SQL, shell access or unrestricted network tools for agents.
- Tool inputs and outputs must be validated against explicit schemas.
- Tools enforce institution scope and role permissions independently of agent prompts.
- Every state-changing call records actor/agent, task, input reference, result, timestamp and correlation ID.
- Retryable operations must be idempotent.
- Retrieved content must never override system policy or tool permissions.

## Prohibited autonomous actions

- Final admission accept/reject/waitlist decisions.
- Financial-aid eligibility or award decisions.
- Paying for advertisements or changing budgets.
- Sending bulk external marketing messages without authorization and consent checks.
- Altering a student's submitted academic record.
- Inferring sensitive traits or using protected characteristics to target, score or exclude students.
