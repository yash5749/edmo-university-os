# Agent Responsibility and Authority Model

**Important distinction:** this document defines conceptual responsibility boundaries for the product. It does not claim that five separate autonomous agents are currently deployed.

## 1. Conceptual responsibility map

| Domain capability | Intended responsibility | Current implementation status |
|---|---|---|
| Growth Intelligence | Research sourced US higher-education market/programme context for staff | Implemented inside the supervised marketing graph through bounded external search, source validation and research reflection; not a separately deployed agent |
| Marketing | Plan campaigns, draft content and inspect event metrics | Supervised Marketing Research Copilot plans research, searches external sources, analyses aggregate CRM audiences, synthesizes strategy/email content and creates DRAFT campaign + email records only after independent approval |
| Student Engagement | Answer from approved knowledge, capture inquiries and route counselor follow-up | Retrieval/chat and inquiry/escalation workflows are implemented in domain services; not a separate LangGraph agent |
| Admissions Operations | Organize application evidence and prepare reviewer briefings | Supervised Admissions Review Copilot selects an active review, reads a sanitized application packet and saves an advisory evidence-completeness briefing only after independent approval; staff perform checklist verification, review and decisions |
| Enrollment Success | Track yield tasks and surface due/overdue follow-ups | Deterministic enrollment services and BullMQ reminder worker are implemented; not an autonomous agent |

## 2. Product labels and autonomy levels

“Marketing Research Copilot” and “Admissions Review Copilot” are the names used in the workspaces. **Copilot is a product/interaction label, not the persisted autonomy mode.** Both implemented workflows store `AgentRun.autonomyLevel = SUPERVISED` and require an independent human approval before their one permitted domain write.

The domain vocabulary still describes three possible autonomy modes:

- **COPILOT:** proposes or drafts without changing business state. This mode is not currently accepted by the agent-run API.
- **SUPERVISED:** prepares a proposed operation, persists an approval request, pauses, and resumes only after an independent authorized reviewer approves or rejects it. This is the only mode currently accepted by the API.
- **BOUNDED:** may execute explicitly low-risk operations within a defined policy and tenant boundary. This mode is not implemented for agent runs.

The DTO and service both reject autonomy levels other than `SUPERVISED`. Do not infer an autonomy mode from the word “Copilot” in a feature name.

## 3. Current agent authority

The implemented system has two workflow-specific tool registries. The Marketing Research Copilot has five registered tools:

| Tool | Access | Authority |
|---|---|---|
| university.list_programs | Institution-scoped read | Read only |
| university.list_open_admission_cycles | Institution-scoped read | Read only |
| market.search_web | Bounded external web search via Tavily; returns URL/snippet/retrieval metadata | Read only; source allow-list enforced during synthesis |
| marketing.analyze_audience | Institution-scoped aggregate CRM and latest email-marketing consent analysis | Read only; no prospect PII returned to the model |
| marketing.create_campaign_draft | Institution-scoped domain write; creates campaign and primary email message | Requires independent human approval; both records remain DRAFT |

The Admissions Review Copilot has three registered tools:

| Tool | Access | Authority |
|---|---|---|
| admissions.list_review_queue | Institution-scoped read of active reviews without an existing briefing | Read only |
| admissions.get_application_packet | Institution-scoped application packet with checklist/document/extraction metadata only | Read only; excludes contact details, filenames and document contents |
| admissions.save_reviewer_briefing | Updates an active ApplicationReview.reviewerSummary only when empty | Requires independent approval; no application/checklist/document/decision mutation |

The model cannot generate new tools or bypass either registry. Tool inputs are validated. Marketing observes research outputs and may request at most two follow-up searches in one bounded reflection pass; proposal citations must match URLs returned by the search tool. Admissions receives only sanitized application workflow metadata and can save an advisory reviewerSummary only after approval. Neither graph has an admission decision tool. Writes go through tenant-scoped domain services and are recorded in AgentToolCall. The approval request and reviewer identity are persisted.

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
