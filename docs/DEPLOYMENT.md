# Render Preview Deployment and Acceptance

**Status date:** 12 December 2026  
**Deployment class:** Synthetic-data preview only; not production-ready

## 1. What the Blueprint creates

The repository-root `render.yaml` provisions a low-cost preview in the Singapore region:

| Resource | Render type | Purpose |
|---|---|---|
| `edmo-web` | Free web service | Next.js web application |
| `edmo-core` | Free web service | NestJS API and BullMQ worker in one service |
| `edmo-database` | Free PostgreSQL | Persistent domain and LangGraph checkpoint data (temporary free plan) |
| `edmo-cache` | Free Key Value | Redis-compatible BullMQ transport |

The browser calls same-origin `/api/*` routes on the web service; Next.js proxies those requests server-to-server over HTTPS to the core service's public Render hostname, supplied through `API_PUBLIC_HOST`. This keeps the staff session cookie on the web origin. This public HTTPS hop is intentional: Render Free web services can send private-network traffic to datastores and paid services, but cannot receive private-network traffic from another service. The `edmo-core` web service also has a public Render subdomain; staff routes still require the server-side session and CORS is restricted to the web origin.

The API and worker are co-located only to keep the first preview on free compute. `scripts/start-api-worker.mjs` starts both processes, applies migrations, verifies the Northstar fixture, seeds it only when missing/incomplete, and stops both processes together. Move the worker to a dedicated paid Render Background Worker before sustained usage or production.

## 2. Apply the Blueprint

1. Push this branch or merge the deployment PR into `main`.
2. In the Render Dashboard, choose **New → Blueprint** and connect `yash5749/edmo-university-os`.
3. Select the branch containing `render.yaml` (use `main` after the PR is merged) and review the resources before applying.
4. Apply the Blueprint without entering AI/Tavily/S3 credentials. It starts in `AI_PROVIDER=mock`, which keeps the web/API/worker usable for route and authentication checks; both live agent workflows deliberately refuse to run with the mock provider.
5. Wait for both web services to report Live/Healthy. The core service applies migrations, verifies the required Northstar baseline and seeds only if that baseline is missing before starting the API and worker.
6. After the services are Live, add the AI/Tavily/S3 secrets in the `edmo-core` Environment settings. Render then restarts the service with the new settings. Do not paste secrets into GitHub, this document, issue comments or application logs.

The default web URL is expected to be `https://edmo-web.onrender.com`; the Blueprint sets this as the core service's `WEB_ORIGIN`. If Render assigns a different web hostname or you attach a custom web domain, update `WEB_ORIGIN` on `edmo-core` manually to that exact HTTPS origin. The `API_PUBLIC_HOST` reference refreshes on Blueprint sync if you rename/recreate the core service. The core API's own `onrender.com` subdomain remains reachable directly; staff API routes still enforce session authorization.

## 3. Required environment values

The Blueprint generates `DEMO_STAFF_PASSWORD` and sets `EDMO_DEMO_MODE=true`. This deliberately enables password hashes for the fictional Northstar seed accounts in this preview only. All six synthetic staff accounts share that generated password:

| Synthetic account | Role |
|---|---|
| `admin@northstar.example` | INSTITUTION_ADMIN |
| `marketing@northstar.example` | MARKETING_MANAGER |
| `admissions-officer@northstar.example` | ADMISSIONS_OFFICER |
| `admissions@northstar.example` | ADMISSIONS_REVIEWER |
| `counselor@northstar.example` | COUNSELOR |
| `enrollment@northstar.example` | ENROLLMENT_MANAGER |

Retrieve the generated password from the Render environment settings and use it only with these fictional demo accounts. The shared password is a convenience for a private prototype walkthrough, not an acceptable real-institution credential policy. Never enable `EDMO_DEMO_MODE` or this shared-password seed behavior for real student data.

Configure these variables on `edmo-core` only when you are ready to run live agents or test document storage. The initial Blueprint intentionally uses mock mode and does not prompt for optional external secrets:

| Variable | Needed for | Notes |
|---|---|---|
| `AI_PROVIDER` | Both agents | Change from the initial `mock` setting to `openai-compatible` after adding the key and model |
| `AI_API_KEY` | Both agents | Required; provider credential |
| `AI_MODEL` | Both agents | Required; choose a model that supports the adapter's chat completions and JSON response mode |
| `AI_BASE_URL` | Non-default provider endpoint | Optional for the default OpenAI endpoint |
| `TAVILY_API_KEY` | Marketing agent | Required for external market research; not needed by Admissions |
| `S3_ENDPOINT` | Private document uploads | Required for non-AWS S3-compatible storage; optional for AWS S3's regional endpoint |
| `S3_REGION` | Private document uploads | Use the region required by your S3-compatible provider |
| `S3_BUCKET` | Private document uploads | A private bucket; do not enable public access |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Private document uploads | Restricted credentials for this bucket only |
| `S3_SESSION_TOKEN` | Temporary credentials only | Optional |

The API defaults to S3 in production and rejects local filesystem storage. Without working S3-compatible credentials, the application can start but document upload/download acceptance tests will fail. Configure HTTPS object storage, block public bucket access, and apply suitable encryption and lifecycle settings at the storage provider. After changing any of these environment variables, wait for the `edmo-core` restart to finish before running the corresponding test.

The application does not send emails, schedule campaigns, process payments or make admissions decisions. Marketing delivery remains simulated.

## 4. Deployment smoke test

After the two web services are Live, run the repository's smoke test from a machine with Node.js 24.24 or later. Obtain the generated demo password from Render and pass it through environment variables rather than committing it:

~~~bash
export EDMO_WEB_URL="https://edmo-web.onrender.com"
export SMOKE_STAFF_EMAIL="admin@northstar.example"
read -s SMOKE_STAFF_PASSWORD
export SMOKE_STAFF_PASSWORD
node scripts/smoke-test-deployment.mjs
unset SMOKE_STAFF_PASSWORD
~~~

The script verifies:

1. The web routes `/`, `/login`, `/marketing` and `/admissions` respond.
2. `/api/health/ready` is reachable through the Next.js proxy and reports both PostgreSQL and Redis as healthy.
3. `GET /api/agent-runs` rejects an unauthenticated request with 401.
4. Staff login returns an HttpOnly session cookie through the proxy.
5. The authenticated session and agent-run list work with that cookie.
6. Logout revokes the session and a subsequent session request returns 401.

Run the smoke script once for the admin account, then again for the Marketing Manager and an Admissions user to exercise each role's login path. It does not create agent runs or modify application records.

## 5. Live agent acceptance

CI uses deterministic fixtures. It does not call a live LLM or Tavily. After the smoke test:

1. Sign in as `marketing@northstar.example`, start the Marketing Research Copilot using the existing Fall 2027 CS segment, inspect the source URLs and claims, and wait for `WAITING_FOR_APPROVAL`.
2. Sign out and sign in as `admin@northstar.example`. Approve the marketing proposal. Verify a Campaign and primary CampaignMessage exist as `DRAFT`; verify no email was sent or scheduled. Repeat with a separate proposal and reject it; verify no draft is created.
3. Sign in as `admissions-officer@northstar.example` and run the Admissions Copilot against `NSU-2027-0001`.
4. Sign out and sign in as `admissions@northstar.example`. Approve the briefing. Verify only the active ApplicationReview.reviewerSummary changes. Application status, checklist state, document state and admission-decision records must remain unchanged.
5. Repeat an Admissions run on a fresh eligible synthetic review to test rejection. The originally seeded review is intentionally excluded after a non-empty reviewer summary is saved.

Record run IDs, model name, cited URLs, reviewer identities and resulting database state. Confirm that every cited source actually supports its claim; the URL allow-list check verifies provenance, not factual correctness. Do not treat a successful model response as verified university policy.

For additional live-run detail, see [Agent Execution](AGENT-EXECUTION.md).

## 6. Free-preview limitations

This Blueprint is intentionally inexpensive, but it is not a stable production topology:

- Free web services spin down after 15 minutes without inbound traffic and take about a minute to wake up. The API and worker are coupled in the same free web service.
- Free Render Postgres instances expire after 30 days. Do not treat this database as a long-term record store.
- Free Key Value does not persist data to disk. Redis queue state can be lost during a restart or service interruption; a queued run may need to be submitted again.
- The worker shares compute and memory with the API. LLM calls, Next.js requests and background jobs compete for a small free instance.
- No production backup/restore, uptime, scaling, alerting or disaster-recovery guarantees are established.
- The demo password is shared across synthetic staff identities and is not an enterprise authentication design.

Render documents these limits in its [free instance guidance](https://render.com/docs/free), [Postgres guidance](https://render.com/docs/postgresql), [Key Value guidance](https://render.com/docs/key-value) and [Blueprint reference](https://render.com/docs/blueprint-spec).

For a sustained environment, use paid always-on web services, a dedicated paid Background Worker, a non-expiring paid Postgres instance with backups, and a persistent Key Value plan. Set the worker and API to the same managed `REDIS_URL`. If you upgrade both web services to plans that support receiving private-network traffic, you can change the Next.js proxy to the core service's private `hostport`; the current free preview intentionally uses the public core hostname. Review costs in Render before upgrading.

## 7. Data and security boundary

Use only the synthetic Northstar University fixture. Do not upload real student data, real transcripts, identification documents, actual email lists or payment records. This preview is not a FERPA-certified or production-secure SIS. Review [Security](SECURITY.md) and [Prototype Scope](PROTOTYPE-SCOPE.md) before sharing access.
