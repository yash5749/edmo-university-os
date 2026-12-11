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

## Compliance note

FERPA, CAN-SPAM, TCPA and other obligations depend on the institution, data, communication channel and operational arrangement. This prototype does not establish legal compliance. Any real deployment requires review by the institution's privacy, security and legal teams, appropriate contracts, and production controls.

## Demo data

Use fictional names and synthetic academic records only. Never upload real student transcripts, passports, immigration documents, financial-aid records or other education records to this repository or its demo environment.
