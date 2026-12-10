# ADR 0002: Institution-Scoped University Domain Model

- Status: Accepted
- Date: 2026-12-10

## Context

The application must support more than one university eventually, but the prototype begins with one demo institution. Marketing, admissions and enrollment agents will read and write the same records. A weak domain model would allow cross-institution references, conflate prospective students with applications, or overwrite historical admissions and consent events.

## Decisions

1. Use a global User identity and institution-scoped InstitutionMembership roles.
2. Add institutionId to every tenant-owned model.
3. Use compound foreign keys containing institutionId and the referenced record ID between tenant-owned entities.
4. Separate AcademicProgram, AdmissionCycle and ProgramOffering; cycle-specific settings live on the offering.
5. Keep Prospect distinct from Application; a prospect may apply more than once and to more than one offering.
6. Snapshot application requirements into checklist items when an application is created.
7. Record consent, campaign events, interactions and admission decisions as traceable events with idempotency/deduplication keys where relevant.
8. Keep ApplicationReview, ApplicationDecision and Enrollment as separate stages.
9. Store document metadata and storage keys in PostgreSQL; store bytes in object storage.
10. Use PostgreSQL Decimal for money and confidence scores.

## Consequences

- Domain services must always receive and validate an authorized institution context.
- Composite relations provide defense in depth against cross-tenant data links.
- Historical application checklists remain stable when program requirements change.
- Agents will act through domain services and cannot bypass business rules.
- Some queries require compound unique selectors; this is intentional.
