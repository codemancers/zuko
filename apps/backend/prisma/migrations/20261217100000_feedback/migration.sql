-- A note from a person to the Zuko team about the product itself: a bug, a confusing screen, an
-- idea, or praise. Not CRM data (no record, no business meaning for the organization), but kept
-- under the same tenant isolation as everything else since it still belongs to one organization.
CREATE TABLE "feedback" (
    "id" BIGSERIAL NOT NULL,
    "organization_id" BIGINT NOT NULL,
    "user_id" BIGINT,
    "actor_type" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "context" TEXT,
    -- The eve chat session this came from (ctx.session.id in the harness tool), so the exact
    -- conversation can be opened again at /chat/s/<session_id> even when context is blank.
    "session_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT "feedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "feedback_organization_id_created_at_idx" ON "feedback"("organization_id", "created_at" DESC);

ALTER TABLE "feedback" ADD CONSTRAINT "feedback_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "feedback" ADD CONSTRAINT "feedback_actor_type_check"
  CHECK ("actor_type" IN ('USER', 'MCP', 'AGENT'));
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_kind_check"
  CHECK ("kind" IN ('bug', 'idea', 'confusing', 'praise', 'other'));
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_body_check"
  CHECK (length("body") BETWEEN 1 AND 4000);
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_context_check"
  CHECK ("context" IS NULL OR length("context") <= 500);
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_session_id_check"
  CHECK ("session_id" IS NULL OR length("session_id") <= 200);

-- Tenant isolation (see the tenancy_foundation migration)
CALL enable_tenant_rls('"feedback"');
