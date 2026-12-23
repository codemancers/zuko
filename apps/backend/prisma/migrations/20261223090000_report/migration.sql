-- A saved report: the layout, the metrics it reads and the filters it opens with. Never the
-- numbers, which are counted again on every open under that reader's own scopes.
CREATE TABLE "report" (
    "id" BIGSERIAL NOT NULL,
    "organization_id" BIGINT NOT NULL,
    "owner_id" BIGINT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'sales_report',
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT timezone('utc'::text, now()),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_pkey" PRIMARY KEY ("id")
);

-- Whose reports, newest first.
CREATE INDEX "report_organization_id_owner_id_updated_at_idx" ON "report"("organization_id", "owner_id", "updated_at" DESC);

ALTER TABLE "report" ADD CONSTRAINT "report_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "report" ADD CONSTRAINT "report_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "report" ADD CONSTRAINT "report_title_check"
  CHECK (length("title") BETWEEN 1 AND 200);
ALTER TABLE "report" ADD CONSTRAINT "report_type_check"
  CHECK (length("type") BETWEEN 1 AND 50);
ALTER TABLE "report" ADD CONSTRAINT "report_version_check"
  CHECK ("version" >= 1);
ALTER TABLE "report" ADD CONSTRAINT "report_content_check"
  CHECK (jsonb_typeof("content") = 'object');

-- Tenant isolation (see the tenancy_foundation migration)
CALL enable_tenant_rls('"report"');
