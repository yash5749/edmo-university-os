# Architecture Overview

**Architecture style:** modular monolith with a separately runnable background worker  
**Status date:** 11 December 2026

## 1. Architecture decisions

EDMO is one npm-workspaces monorepo with three runtime applications and shared packages. The API owns domain rules and HTTP boundaries. The worker owns asynchronous agent execution and reminder refresh. PostgreSQL is the persistent source of truth. Redis transports background jobs; it is not the business workflow database.

This keeps the prototype simple enough to run locally while preserving domain boundaries that can be extracted later if scaling, security ownership or team boundaries justify it.

## 2. Runtime components

| Component | Repository path | Responsibility |
|---|---|---|
| Web | apps/web | Next.js staff workspaces, login and prospective-student chat |
| API | apps/api | NestJS HTTP API, validation, staff authentication guard, role checks and domain services |
| Worker | apps/worker | BullMQ consumers for supervised agent runs and enrollment reminder refresh |
| Database package | packages/database | Prisma schema/client, PostgreSQL adapter, migrations, synthetic seed |
| Shared package | packages/shared | Queue names and shared queue/API contracts |
| AI provider package | packages/ai-provider | Provider-neutral generation/embedding contracts, deterministic mock and OpenAI-compatible HTTP adapter |

### Runtime topology

~~~mermaid
flowchart TB
  subgraph Clients
    Staff[Staff browser]
    Student[Prospective-student browser]
  end

  subgraph Apps[EDMO runtime]
    Web[Next.js web app]
    API[NestJS API]
    Worker[BullMQ worker]
  end

  subgraph State[State and transport]
    PG[(PostgreSQL)]
    Redis[(Redis)]
    Checkpoints[(LangGraph checkpoints in PostgreSQL)]
  end

  subgraph Providers[Adapters]
    AI[AI provider adapter]
    LocalFiles[Private local filesystem]
    S3[Private S3-compatible object store]
  end

  Staff --> Web
  Student --> Web
  Web -->|HTTP /api| API
  API -->|Prisma| PG
  API -->|enqueue jobs| Redis
  Redis --> Worker
  Worker -->|Prisma| PG
  Worker -->|PostgresSaver| Checkpoints
  API --> AI
  Worker --> AI
  API --> LocalFiles
  API --> S3
~~~

The S3-compatible adapter is implemented, but a real cloud bucket is not provisioned by this repository. In development, document storage defaults to the private local filesystem. In production, the application defaults to the S3-compatible provider and rejects local filesystem storage.

## 3. Request and persistence boundaries

### Web and API

- The browser talks to the NestJS API using the configured NEXT_PUBLIC_API_URL.
- The API uses a global /api prefix and DTO validation with whitelist and forbidNonWhitelisted enabled.
- Staff authentication is based on a server-side session cookie. The selected active institution membership determines the tenant context.
- Development tenant headers remain available for local workflow verification only. Production rejects header-based tenant selection.
- Public student-chat routes use a random conversation session token in the x-student-session-token header; the stored session token is hashed.
- Domain services check membership, role and institution context before returning or mutating tenant-owned records.

### PostgreSQL and Redis

- PostgreSQL stores institutions, memberships, prospects, consent, campaigns, student conversations, applications, documents metadata, reviews, decisions, enrollment tasks, reminders, agent run audit records and staff audit metadata.
- Prisma uses the PostgreSQL adapter configured in the database package.
- Redis/BullMQ transports asynchronous agent start/resume and reminder refresh jobs.
- LangGraph's PostgresSaver stores graph checkpoints in PostgreSQL, keyed by the AgentRun ID/thread ID. BullMQ is not the graph checkpoint store.

## 4. Supervised agentic marketing research

The implemented agent is one supervised marketing research workflow. It is not a general multi-department agent framework and does not delegate admissions decisions, payments or outbound communication.

### Agent execution sequence

~~~mermaid
flowchart TD
  A["Marketing manager submits objective in AI Marketing Copilot"] --> B["API validates staff context and idempotency key"]
  B --> C["Persist AgentRun and enqueue BullMQ start job"]
  C --> D["Worker invokes LangGraph using AgentRun checkpoint thread"]
  D --> E["LLM selects programme, audience segment and market queries"]
  E --> F["Execute university, CRM audience and Tavily search tools"]
  F --> G["Persist tool outputs and source evidence"]
  G --> H["LLM observes evidence and assesses gaps"]
  H --> I{"More evidence needed?"}
  I -->|Yes, bounded| J["Run up to two follow-up searches"]
  J --> K["Synthesize source-backed findings, strategy and email draft"]
  I -->|No| K
  K --> L["Persist proposal and approval request"]
  L --> M["Pause graph for independent reviewer"]
  M --> N{"Reviewer decision"}
  N -->|Approved| O["Resume graph and atomically create campaign + email DRAFT"]
  O --> P["Audit write and complete run"]
  N -->|Rejected| Q["Skip write and complete run"]
~~~

**Registered tools**

| Tool | Capability | Policy |
|---|---|---|
| university.list_programs | Read active programmes for the current institution | Read-only |
| university.list_open_admission_cycles | Read open cycles for the current institution | Read-only |
| market.search_web | Bounded Tavily Search API query returning source URLs, snippets and retrieval metadata | Read-only; citations validated against returned URLs |
| marketing.analyze_audience | Aggregate institution-scoped CRM and email-consent analysis | Read-only; no prospect PII sent to the model |
| marketing.create_campaign_draft | Create campaign and primary email message as DRAFT | Requires independent human approval |

The graph makes multiple model calls: research planning, evidence reflection (including an optional bounded follow-up), and campaign synthesis. Tool outputs are persisted and passed to subsequent reasoning. The planner cannot add tools. Query, campaign fields, institution-owned segment IDs and cited URLs are validated. There is no arbitrary SQL, shell or unrestricted network tool. Sending and scheduling tools are not registered.

Live agent execution requires an OpenAI-compatible LLM configuration and TAVILY_API_KEY. The default mock provider is deliberately rejected for live marketing agent runs. CI uses deterministic fixture implementations to verify orchestration and approval behavior; this does not validate live vendor connectivity or research quality.

The API exposes create/list/get/review endpoints for agent runs. The Marketing workspace now exposes the AI Marketing Copilot prompt, task timeline, research findings/source links, proposal and approval controls.

## 5. Marketing workflow

~~~mermaid
sequenceDiagram
  autonumber
  actor Manager
  participant UI as Marketing workspace
  participant API as Marketing API
  participant DB as PostgreSQL

  Manager->>UI: Create prospect / segment / campaign
  UI->>API: POST /marketing/prospects, /segments, /campaigns
  API->>DB: Persist institution-scoped CRM and campaign records
  Manager->>UI: Generate email content
  UI->>API: POST /campaigns/:id/generate-content
  API->>DB: Persist email draft
  Manager->>UI: Request approval
  UI->>API: POST /campaigns/:id/request-approval
  API->>DB: Persist campaign approval request
  Manager->>UI: Independent reviewer approves
  UI->>API: POST /approvals/:id/review
  API->>DB: Persist reviewer decision
  Manager->>UI: Simulate delivery
  UI->>API: POST /campaigns/:id/simulate-delivery
  API->>DB: Recheck consent and write synthetic events
  API-->>UI: Simulated result and stored metrics
~~~

The final consent check is performed during the simulated-delivery operation. The operation does not call an email provider. It records prototype delivery/engagement events, which are the source for the displayed event metrics.

## 6. Student engagement workflow

~~~mermaid
flowchart TD
  A["Student opens chat"] --> B["API starts a conversation"]
  B --> C["Persist conversation and token hash"]
  C --> D["Return conversation ID and session token"]
  D --> E["Student sends a question"]
  E --> F["Validate conversation session token"]
  F --> G["Load institution scoped knowledge chunks"]
  G --> H["AI provider prepares an answer"]
  H --> I["Validate citations against retrieved chunks"]
  I --> J["Persist student and assistant messages"]
  J --> K["Return answer and citations"]
  K --> L{"Counselor follow up requested"}
  L -->|No| M["Continue chat"]
  L -->|Yes| N["Student submits inquiry details"]
  N --> O["Validate inquiry and normalize email"]
  O --> P{"Inquiry already exists in this conversation"}
  P -->|Yes| Q["Reuse existing inquiry and escalation"]
  P -->|No| R["Find or create prospect by normalized email"]
  R --> S["Create inquiry linked to prospect"]
  S --> T["Create counselor escalation and interaction"]
  Q --> U["Mark conversation as escalated"]
  T --> U
  U --> V["Return inquiry confirmation"]
~~~

Knowledge ingestion currently accepts pasted text, chunks it and stores provider/model-tagged embeddings. Retrieval uses a hybrid lexical and cosine-similarity approach over a small PostgreSQL-backed corpus. It is not a large-scale vector-search architecture and does not crawl URLs.

## 7. Admissions workflow

~~~mermaid
flowchart TD
  Inquiry[Student inquiry] --> Create[Staff creates application]
  Create --> Snapshot[Snapshot offering requirements]
  Snapshot --> Upload[Upload private PDF or text evidence]
  Upload --> Extract[Advisory text extraction]
  Extract --> Checklist{Required checklist items verified or waived?}
  Checklist -- No --> Followup[Staff requests / reviews missing evidence]
  Followup --> Upload
  Checklist -- Yes --> Queue[Assign reviewer and prepare advisory briefing]
  Queue --> Review[Human reviewer completes review]
  Review --> Decision[Authorized staff records decision and rationale]
  Decision --> Accepted{Decision accepted?}
  Accepted -- Yes --> Offer[Create OFFERED enrollment and yield tasks]
  Accepted -- No --> End[Application decision recorded]
~~~

The extractor reads text layers from PDF and UTF-8 text. It does not OCR scanned pages. Extraction and reviewer summaries are advisory. Staff verification, completed review and a staff-attributed decision are separate gates.

## 8. Enrollment and reminder workflow

~~~mermaid
flowchart TD
  Accepted[Human ACCEPTED decision] --> Offer[Create OFFERED enrollment and yield tasks]
  Offer --> Accept[Staff records offer acceptance reference]
  Accept --> Deposit[Staff configures deposit amount, currency and due date]
  Deposit --> Paid[Staff records externally verified payment reference]
  Paid --> Tasks{All required tasks completed or waived with reason?}
  Tasks -- No --> Work[Staff updates yield tasks]
  Work --> Tasks
  Tasks -- Yes --> Confirm[Authorized staff confirms enrolled]
  Confirm --> Complete[Enrollment and related lifecycle state updated]

  Due[Pending tasks with due dates] --> Scheduler[Reminder refresh at startup and hourly]
  Scheduler --> Reminder[Persist DUE_SOON / DUE_TODAY / OVERDUE]
  Reminder --> StaffUI[In-app staff reminder list]
  StaffUI --> Ack[Acknowledge or dismiss]
~~~

EDMO records payment references; it does not charge students or connect to a payment gateway. Reminder notifications remain inside the application; no email or SMS is sent.

## 9. AI provider and storage boundaries

### AI provider

The domain packages depend on the AiProvider contract in packages/ai-provider. The environment selects:
- mock — deterministic provider that requires no external API key; it is rejected for live marketing agent runs;
- openai-compatible — chat-completion and embeddings endpoints compatible with the configured base URL. The marketing agent uses this provider for planning, research reflection and campaign synthesis.

External market search is provided by a bounded Tavily Search API adapter configured with TAVILY_API_KEY. Search results are normalized to source URL, title, snippet, optional published date and retrieval timestamp.

The presence of unused vendor key placeholders in .env.example does not mean Gemini or Anthropic adapters are implemented. The selectable providers are mock and OpenAI-compatible.

### Private documents

- PostgreSQL stores document metadata, checksum, provider and opaque storage key.
- Bytes are written to .private-documents by default in development.
- S3-compatible operations are signed by the application using AWS Signature Version 4.
- Raw object URLs are not returned to the browser.
- Bucket policy, encryption, lifecycle, retention, versioning and recovery are not provisioned by this repository; the storage account owner must configure them.

## 10. Trust boundaries

| Boundary | Treatment |
|---|---|
| Browser input | Validate DTOs; never trust tenant IDs or user-supplied object paths |
| Staff identity | Resolve session server-side; validate active membership and role |
| Development tenant headers | Local-only test path; rejected in production |
| Student session | Random opaque token; store hash and require token on conversation routes |
| Retrieved knowledge | Treat source text as data, not instructions; validate citations |
| Model output | Schema-validate and policy-check before a tool or domain write |
| Agent tools | Fixed allow-list; tenant-scoped domain service; audit tool calls |
| Documents | Validate type/signature and size; use generated private storage keys |
| External side effects | Marketing send and payment processing are not implemented |

See [Security](SECURITY.md), [Agent Execution](AGENT-EXECUTION.md) and [Prototype Scope](PROTOTYPE-SCOPE.md) for the controls and known limitations.
