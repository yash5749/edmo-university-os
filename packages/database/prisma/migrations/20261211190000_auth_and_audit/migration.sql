ALTER TABLE "users" ADD COLUMN "passwordHash" VARCHAR(255);

CREATE TABLE "auth_sessions" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "membershipId" UUID,
  "tokenHash" VARCHAR(64) NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "revokedAt" TIMESTAMPTZ(6),
  "lastSeenAt" TIMESTAMPTZ(6),
  "userAgent" VARCHAR(500),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "auth_sessions_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "institution_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "auth_sessions_tokenHash_key" ON "auth_sessions"("tokenHash");
CREATE INDEX "auth_sessions_userId_expiresAt_idx" ON "auth_sessions"("userId", "expiresAt");
CREATE INDEX "auth_sessions_membershipId_expiresAt_idx" ON "auth_sessions"("membershipId", "expiresAt");

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL,
  "institutionId" UUID,
  "actorMembershipId" UUID,
  "actorUserId" UUID,
  "requestId" UUID NOT NULL,
  "action" VARCHAR(240) NOT NULL,
  "httpMethod" VARCHAR(10) NOT NULL,
  "route" VARCHAR(1000) NOT NULL,
  "entityType" VARCHAR(80),
  "entityId" VARCHAR(80),
  "statusCode" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_logs_institutionId_createdAt_idx" ON "audit_logs"("institutionId", "createdAt");
CREATE INDEX "audit_logs_actorMembershipId_createdAt_idx" ON "audit_logs"("actorMembershipId", "createdAt");
CREATE INDEX "audit_logs_requestId_idx" ON "audit_logs"("requestId");
