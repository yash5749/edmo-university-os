# ADR 0002: Institution-Scoped University Domain Model

- Status: Accepted
- Date: 2026-12-10

## Decisions

1. Use global User identities and institution-scoped memberships.
2. Include institutionId on every tenant-owned model.
3. Use compound (institutionId, relatedId) foreign keys for tenant-owned relationships.
4. Separate AcademicProgram, AdmissionCycle and ProgramOffering.
5. Keep Prospect distinct from Application.
6. Snapshot requirements into application checklists.
7. Preserve consent, campaign engagement and admission decision history.
8. Separate ApplicationReview, ApplicationDecision and Enrollment.
9. Store document metadata in PostgreSQL and bytes in object storage.
10. Store money and confidence using Decimal.

## Consequences

The API must authorize institution context for every request in addition to relying on database constraints. Composite keys prevent cross-institution references. The historical application checklist remains stable if program requirements change. The current agent workers access tenant-owned records through fixed tool adapters that validate inputs and include institution scope in Prisma queries; the model cannot generate SQL or access the database directly. This is a worker-side tool boundary, not a call into NestJS domain services.
