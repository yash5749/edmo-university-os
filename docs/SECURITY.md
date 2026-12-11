# Security and Data Handling Baseline

This repository is a prototype scaffold. It is not approved for production student data.

## Required controls as features are implemented

- Enforce institution/tenant scope in every service and query.
- Use role-based access control and least privilege.
- Store credentials in environment variables or managed secrets; never commit `.env` files.
- Restrict document access using authenticated, short-lived access mechanisms.
- Encrypt traffic in transit and storage at rest in production.
- Keep sensitive student data out of logs, prompts, analytics events and error messages unless explicitly required and protected.
- Record access to sensitive records and all state-changing agent tool calls.
- Define retention and deletion policies with the institution.
- Use consent and channel-specific opt-out state before marketing communication.
- Student chat sessions must use high-entropy opaque tokens; persist only token hashes.
- Validate student-facing citations against tenant-scoped source records actually retrieved for the answer.
- Do not use student chat responses to make admissions or financial-aid decisions.
- Collect only inquiry details required for an explicit counsellor follow-up and define retention before production use.
- Keep application document bytes in a private store outside the public web root. Never put storage keys or raw file bytes in browser-facing application records.
- Validate uploaded file type using both declared MIME type and file signature; enforce byte limits and generated storage keys.
- Authorize every application/document read and download against an active institution membership. Do not expose public document URLs.
- Treat extracted document text and model-produced fields as untrusted. Extraction must never verify authenticity, eligibility or admission readiness.
- Require human-attributed checklist verification/waiver, completed reviewer assignment, and human rationale for every admission decision.
- Only an authorized enrollment manager or institution administrator can record offer acceptance, configure deposit tracking, record a verified deposit reference, waive yield tasks or confirm enrolment.
- Deposit records are tracking assertions, not payment processing. Integrate a verified payment provider and reconciliation controls before using real financial records.
- Yield reminders are in-app only. Do not send enrollment messages unless channel-specific consent, delivery approvals, suppression and audit controls are integrated.
- Label funnel/conversion metrics with their data definitions. A campaign CONVERTED event is attribution metadata and is not proof of causal lift.
- Treat model output and retrieved documents as untrusted input.
- Require human authorization for consequential actions.

## Staff authentication and audit baseline

- Staff sign-in verifies a per-user scrypt password hash; plaintext passwords are never stored.
- Login issues a random 256-bit opaque session token. Only its SHA-256 digest is persisted in PostgreSQL.
- The token is held in an HttpOnly, SameSite=Strict cookie scoped to /api; production cookies use Secure and sessions expire after 12 hours.
- Staff users select one of their active institution memberships. The API derives institution and membership context from the session, not from client-supplied tenant headers.
- Development tenant headers remain available only outside production. Production staff routes reject them.
- Staff route access and responses are written to audit_logs with actor, tenant, route, request ID and status metadata; request bodies and document/chat content are excluded.
- Mutating cookie-authenticated requests validate Origin against WEB_ORIGIN when an Origin header is supplied.
- Logout revokes the server-side session; inactive memberships and suspended institutions are rejected on every authenticated request.

## Remaining production controls

This is a prototype authentication baseline, not a complete enterprise identity service. Password reset, MFA, SSO/SAML/OIDC, distributed login throttling/account lockout, forced password rotation, session refresh, formal audit retention/export controls and independent penetration testing are not implemented. The shared demo password is for local/test data only. Do not run the synthetic seed in a production environment or use real student records before institutional security review.

## Compliance note

FERPA, CAN-SPAM, TCPA and other obligations depend on the institution, data, communication channel and operational arrangement. This prototype does not establish legal compliance. Any real deployment requires review by the institution's privacy, security and legal teams, appropriate contracts, and production controls.

## Demo data

Use fictional names and synthetic academic records only. Never upload real student transcripts, passports, immigration documents, financial-aid records or other education records to this repository or its demo environment.

## Private document storage provider

Local development and CI use the filesystem adapter. Production defaults to the S3-compatible adapter and refuses to use the local filesystem. Configure a private, non-public bucket, HTTPS endpoint, restricted credentials with only the required object read/write/delete permissions, and a region. The API signs each object request with AWS Signature Version 4; raw object URLs are not returned to browsers. For AWS, prefer short-lived credentials supplied by the deployment secret/identity mechanism. S3-compatible providers can use `S3_ENDPOINT`.

The adapter does not configure bucket policy, server-side encryption, lifecycle retention, versioning or replication. Those must be configured and verified at the storage account before production use.
