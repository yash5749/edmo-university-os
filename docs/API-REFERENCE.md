# API Reference

**Local base URL:** http://localhost:4000/api  
**Global prefix:** /api  
**Status date:** 12 December 2026

This is a route inventory for the controllers currently registered in the NestJS API. Request DTOs and service-layer authorization remain the source of truth for exact field validation and business rules.

## 1. Request context and authentication

### Staff routes

Protected staff route groups include agent runs, marketing, admissions staff, enrollment staff and student-engagement staff.

Preferred request context:
1. Sign in through POST /api/auth/login.
2. The API sets the HttpOnly edmo_session cookie, scoped to /api.
3. If the account has more than one active membership, select one through POST /api/auth/membership.
4. The API derives user, institution, membership and role from the server-side session.
5. Logout revokes the server-side session and clears the cookie.

Local-only verification context:
- Outside production, staff workflow tests may send both x-institution-id and x-membership-id.
- This path is not a production authentication mechanism. Production requires a valid session and rejects tenant headers as authority.

### Student chat routes

Student conversations are not staff sessions:
- Start a conversation using the public conversation-start route.
- The response returns a conversation ID and opaque student session token.
- Send the token in x-student-session-token for messages and inquiry submission.
- The raw token is not stored in PostgreSQL; the server stores its hash.

## 2. Health

| Method | Route | Purpose | Access |
|---|---|---|---|
| GET | /api/health | Process liveness/status | Public |
| GET | /api/health/ready | Readiness check including PostgreSQL and Redis/BullMQ transport | Public |

## 3. Staff authentication

| Method | Route | Purpose |
|---|---|---|
| POST | /api/auth/login | Verify credentials and issue session cookie |
| GET | /api/auth/session | Return current session and active memberships |
| GET | /api/auth/memberships | List memberships for the current session |
| POST | /api/auth/membership | Select an active institution membership |
| POST | /api/auth/logout | Revoke the session and clear the cookie |

Login accepts email and password. Membership selection accepts membershipId. See StaffLoginDto and SelectMembershipDto for validation.

## 4. Agent runs

All routes require authenticated staff context derived from the active institution membership. Run creation requires an `Idempotency-Key` header containing 8–180 characters. Reusing a key is allowed only for the same institution, requester, workflow type and objective; a conflicting reuse returns a conflict.

| Method | Route | Purpose |
|---|---|---|
| POST | /api/agent-runs | Create a supervised run from a natural-language objective |
| GET | /api/agent-runs | List institution-scoped runs |
| GET | /api/agent-runs/:runId | Read run state and audit details |
| POST | /api/agent-runs/:runId/approval | Approve/reject the pending request |

CreateAgentRunDto accepts a 20–1500 character objective, optional `workflowType` (`MARKETING_RESEARCH` or `ADMISSIONS_REVIEW`), and only `SUPERVISED` autonomy. If omitted, workflowType defaults to MARKETING_RESEARCH. ReviewAgentApprovalDto accepts APPROVE or REJECT, with an optional reason up to 500 characters.

Workflow role matrix (applies to both run creation and approval review):
- `MARKETING_RESEARCH`: INSTITUTION_ADMIN and MARKETING_MANAGER.
- `ADMISSIONS_REVIEW`: INSTITUTION_ADMIN, ADMISSIONS_OFFICER and ADMISSIONS_REVIEWER.
- The requester cannot approve their own run. The API compares the underlying user IDs, so changing membership alone for the same user does not satisfy independent review.

Workflow capabilities:
- MARKETING_RESEARCH: LLM research planning, programme/cycle reads, Tavily external search, aggregate CRM audience analysis, bounded research reflection, source-backed synthesis and independent approval before saving campaign + email DRAFT records. Requires AI_PROVIDER=openai-compatible, AI_API_KEY, AI_MODEL and TAVILY_API_KEY in the worker environment.
- ADMISSIONS_REVIEW: LLM selection from an eligible review queue, privacy-filtered application packet reads, evidence-completeness briefing and independent approval before saving reviewerSummary only. Requires the LLM provider but does not require Tavily.

Both workflows use workflow-specific staff roles and reject self-approval. The mock provider is not accepted for live agent runs. Admissions tooling cannot change checklist/document status, application status or admission decisions.

## 5. Marketing

All routes require staff context.

| Method | Route | Purpose |
|---|---|---|
| GET | /api/marketing/demo-context | Local workspace context helper |
| GET | /api/marketing/dashboard | Marketing summary metrics |
| GET | /api/marketing/prospects | Search/filter prospects; supports q, stage and source |
| POST | /api/marketing/prospects | Create a prospect |
| POST | /api/marketing/consent | Record a consent change |
| GET | /api/marketing/segments | List audience segments |
| POST | /api/marketing/segments | Create a validated segment |
| GET | /api/marketing/segments/:segmentId/preview | Preview segment members/count |
| GET | /api/marketing/campaigns | List campaigns |
| POST | /api/marketing/campaigns | Create a campaign draft |
| POST | /api/marketing/campaigns/:campaignId/generate-content | Generate/persist advisory email content |
| GET | /api/marketing/campaigns/:campaignId/audience | Preview consent-aware campaign audience |
| POST | /api/marketing/campaigns/:campaignId/request-approval | Submit a campaign for independent review |
| GET | /api/marketing/approvals | List campaign approvals |
| POST | /api/marketing/approvals/:approvalId/review | Approve or reject a campaign |
| POST | /api/marketing/campaigns/:campaignId/simulate-delivery | Record simulated delivery events; no external send |
| GET | /api/marketing/campaigns/:campaignId/metrics | Return metrics derived from stored campaign events |
| POST | /api/marketing/campaigns/:campaignId/engagement | Record a simulated engagement event |

## 6. Student engagement

Public conversation routes use x-student-session-token after a conversation is created. Staff routes require staff context.

| Method | Route | Purpose | Access |
|---|---|---|---|
| GET | /api/student-engagement/institutions/:slug | Public institution chat context | Public |
| POST | /api/student-engagement/institutions/:slug/conversations | Start a student conversation | Public |
| POST | /api/student-engagement/conversations/:conversationId/messages | Submit question and receive answer/citations | Student session token |
| POST | /api/student-engagement/conversations/:conversationId/inquiry | Submit counselor inquiry | Student session token |
| GET | /api/student-engagement/staff/demo-context | Staff workspace context helper | Staff |
| GET | /api/student-engagement/staff/knowledge | List knowledge sources | Staff |
| POST | /api/student-engagement/staff/knowledge | Ingest approved pasted text | Staff |
| GET | /api/student-engagement/staff/counselor-queue | List counselor escalations | Staff |
| POST | /api/student-engagement/staff/counselor-queue/:escalationId/claim | Claim an escalation | Staff |
| POST | /api/student-engagement/staff/counselor-queue/:escalationId/resolve | Resolve an escalation | Staff |

## 7. Admissions

All staff routes require staff context. Document upload uses multipart/form-data with file as the upload field and documentType as an accompanying field. The controller limits file size to 10 MiB and one file per request.

| Method | Route | Purpose |
|---|---|---|
| GET | /api/admissions/staff/demo-context | Staff workspace context helper |
| GET | /api/admissions/staff/dashboard | Admissions summary metrics |
| GET | /api/admissions/staff/inquiries | List student inquiries |
| GET | /api/admissions/staff/offerings | List open programme offerings |
| GET | /api/admissions/staff/applications | List applications |
| POST | /api/admissions/staff/applications/from-inquiry | Create application from inquiry |
| GET | /api/admissions/staff/applications/:applicationId | Read application, checklist, documents and reviews |
| POST | /api/admissions/staff/applications/:applicationId/submit | Submit/refresh application status |
| POST | /api/admissions/staff/applications/:applicationId/documents | Upload PDF/text evidence |
| GET | /api/admissions/staff/documents/:documentId/download | Download a private document |
| POST | /api/admissions/staff/documents/:documentId/extract | Run advisory text extraction |
| POST | /api/admissions/staff/applications/:applicationId/checklist/:itemId/review | Review a checklist item |
| POST | /api/admissions/staff/applications/:applicationId/reviews | Assign/queue a reviewer |
| POST | /api/admissions/staff/reviews/:reviewId/complete | Complete a human review with notes |
| POST | /api/admissions/staff/applications/:applicationId/decision | Record staff-attributed admission decision |

## 8. Enrollment and yield

All routes require staff context.

| Method | Route | Purpose |
|---|---|---|
| GET | /api/enrollment/staff/demo-context | Staff workspace context helper |
| GET | /api/enrollment/staff/dashboard | Enrollment dashboard metrics |
| GET | /api/enrollment/staff/analytics | Funnel and conversion analytics |
| GET | /api/enrollment/staff/enrollments | List enrollments |
| GET | /api/enrollment/staff/enrollments/:enrollmentId | Read one enrollment and tasks |
| POST | /api/enrollment/staff/enrollments/:enrollmentId/accept-offer | Record offer acceptance reference |
| POST | /api/enrollment/staff/enrollments/:enrollmentId/configure-deposit | Configure deposit obligation |
| POST | /api/enrollment/staff/enrollments/:enrollmentId/record-deposit | Record an externally verified payment reference |
| POST | /api/enrollment/staff/enrollment-tasks/:taskId | Update task status/notes |
| POST | /api/enrollment/staff/enrollments/:enrollmentId/confirm | Confirm final enrollment |
| POST | /api/enrollment/staff/reminders/refresh | Refresh in-app reminders |
| GET | /api/enrollment/staff/reminders | List reminders; accepts status filter |
| POST | /api/enrollment/staff/reminders/:reminderId | Acknowledge or dismiss a reminder |

## 9. API behavior notes

- All request bodies are validated by DTOs; unknown fields are rejected.
- Domain services enforce institution scope and role requirements in addition to the route guard.
- Development tenant headers are for local verification, not browser identity.
- Simulated marketing delivery does not call an external email provider.
- Student chat uses a conversation-scoped bearer token, not a staff session cookie.
- Admission document downloads are authenticated and private; no public object URL is returned.
- Deposit recording is a staff-recorded reference, not a payment transaction.
- Enrollment reminders are in-app records only.

For workflow behavior and state boundaries, see [Architecture](ARCHITECTURE.md) and [Prototype Scope](PROTOTYPE-SCOPE.md).
