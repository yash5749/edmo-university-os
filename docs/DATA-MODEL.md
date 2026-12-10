# University Domain Model

## Key modeling decisions

- A global User can have memberships in multiple institutions. InstitutionMembership assigns the role and access boundary.
- Every tenant-owned record includes institutionId. Composite foreign keys use (institutionId, relatedId), making cross-institution relationships fail at the database layer. API services must also authorize and scope every query.
- AcademicProgram is the enduring catalog item. AdmissionCycle represents an intake. ProgramOffering connects a program to a cycle and owns cycle-specific deadlines, fee and status.
- Prospect is a recruitment contact. Application is a submission for a specific ProgramOffering. A prospect can apply to more than one program or cycle.
- ApplicationChecklistItem stores a snapshot of the requirements that applied when the application was created.
- ConsentRecord preserves channel, purpose, source, notice version, evidence and event key. A missing grant is not consent.
- Campaign audience membership is a selected audience snapshot; CampaignEvent stores delivery and engagement outcomes.
- ApplicationReview records the human workflow. ApplicationDecision records a human-attributed outcome. Enrollment is a separate post-admission state.
- PostgreSQL stores document metadata and storage keys. File bytes belong in object storage. Model extraction is not verification.
- Amounts and confidence scores use Decimal, never floating point.

Northstar University is fictional. All records, requirements, decisions and dates in the seed are illustrative only.
