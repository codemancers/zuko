-- CreateTable
CREATE TABLE "record_assignment" (
    "id" BIGSERIAL NOT NULL,
    "organization_id" BIGINT NOT NULL,
    "record_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "role" TEXT NOT NULL,
    "created_by" BIGINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT "record_assignment_pkey" PRIMARY KEY ("id")
);

-- A member holds one role on a record.
CREATE UNIQUE INDEX "record_assignment_organization_id_record_id_user_id_key"
  ON "record_assignment"("organization_id", "record_id", "user_id");
CREATE INDEX "record_assignment_organization_id_user_id_idx"
  ON "record_assignment"("organization_id", "user_id");

ALTER TABLE "record_assignment" ADD CONSTRAINT "record_assignment_organization_id_record_id_fkey"
  FOREIGN KEY ("organization_id", "record_id") REFERENCES "object_record"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "record_assignment" ADD CONSTRAINT "record_assignment_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "record_assignment" ADD CONSTRAINT "record_assignment_role_check"
  CHECK ("role" IN ('ASSIGNEE', 'REVIEWER', 'COLLABORATOR', 'OBSERVER'));

-- The assignee must be a member of the row's organization.
CREATE FUNCTION record_assignment_same_organization() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "member" WHERE "user_id" = NEW."user_id" AND "organization_id" = NEW."organization_id"
  ) THEN
    RAISE EXCEPTION 'user % is not a member of organization %', NEW."user_id", NEW."organization_id"
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER record_assignment_same_organization
  BEFORE INSERT OR UPDATE OF "user_id", "organization_id" ON "record_assignment"
  FOR EACH ROW EXECUTE FUNCTION record_assignment_same_organization();

-- Tenant isolation (see the tenancy_foundation migration)
CALL enable_tenant_rls('"record_assignment"');
