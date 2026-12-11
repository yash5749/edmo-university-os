# Agent Responsibility and Authority Model

**Important distinction:** this document defines conceptual responsibility boundaries for the product. It does not claim that five separate autonomous agents are currently deployed.

## 1. Conceptual responsibility map

| Domain capability | Intended responsibility | Current implementation status |
|---|---|---|
| Growth Intelligence | Summarize sourced market/programme context for staff | Not a separate implemented agent; the current agent graph can read only tenant programmes and open cycles |
| Marketing | Plan campaigns, draft content and inspect event metrics | One supervised LangGraph marketing workflow is implemented; its write tool creates DRAFT campaigns only |
| Student Engagement | Answer from approved knowledge, capture inquiries and route counselor follow-up | Retrieval/chat and inquiry/escalation workflows are implemented in domain services; not a separate LangGraph agent |
| Admissions Operations | Organize application evidence and prepare reviewer briefings | Document extraction and reviewer briefing are advisory domain-service capabilities; staff perform checklist verification, review and decisions |
| Enrollment Success | Track yield tasks and surface due/overdue follow-ups | Deterministic enrollment services and BullMQ reminder worker are implemented; not an autonomous agent |

## 2. Autonomy levels

The domain vocabulary describes three possible levels:

- **Copilot:** proposes or drafts; it does not mutate business state.
- **Supervised:** prepares an operation and pauses for a named human approval.
- **Bounded:** may execute explicitly low-risk operations within a defined policy and tenant boundary.

The current LangGraph implementation accepts only SUPERVISED autonomy. The conceptual levels above are not evidence that Copilot or Bounded autonomous workflows have been implemented.

## 3. Current agent authority

The implemented planner has exactly three registered tools:

| Tool | Access | Authority |
|---|---|---|
| university.list_programs | Institution-scoped read | Read only |
| university.list_open_admission_cycles | Institution-scoped read | Read only |
| marketing.create_campaign_draft | Institution-scoped domain write | Requires an independent human approval; creates DRAFT only |

The model cannot generate new tools or bypass the registry. Tool inputs are validated. Writes go through tenant-scoped domain services and are recorded in AgentToolCall. The approval request and reviewer identity are persisted.

## 4. Human authority boundaries

The prototype does not delegate these actions to an AI model:
- Final admission accept/reject/waitlist/defer decision.
- Financial-aid eligibility or award decision.
- Verification of student-uploaded documents or authenticity of extracted values.
- Recording a real payment transaction.
- Final confirmation that a student is enrolled.
- Sending a real marketing campaign or other external communication.

The system may prepare information or an advisory summary, but staff remain accountable for those decisions.

## 5. Tool rules

- No arbitrary SQL, shell access or unrestricted network tools.
- Tool inputs and outputs must be validated against explicit schemas.
- Tools enforce institution scope and role permissions independently of model prompts.
- State-changing calls record actor/agent, task, input reference, result and correlation context.
- Retryable operations must be idempotent.
- Retrieved content is data, not an instruction that can override application policy.
- Model output must not be treated as verified evidence.
