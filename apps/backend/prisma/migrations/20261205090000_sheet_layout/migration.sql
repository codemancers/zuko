-- How a sheet is laid out: column order, visibility, pinning and widths. A row with a user is that
-- person's own layout; a row without one is the organization's default (nothing reads or writes
-- those yet).
CREATE TABLE "sheet_layout" (
    "id" BIGSERIAL NOT NULL,
    "organization_id" BIGINT NOT NULL,
    "user_id" BIGINT,
    "sheet_key" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT timezone('utc'::text, now()),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sheet_layout_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sheet_layout_user_id_idx" ON "sheet_layout"("user_id");

-- One layout per person and sheet, and one default per organization and sheet.
CREATE UNIQUE INDEX "sheet_layout_user_key" ON "sheet_layout"("organization_id", "user_id", "sheet_key")
  WHERE "user_id" IS NOT NULL;
CREATE UNIQUE INDEX "sheet_layout_default_key" ON "sheet_layout"("organization_id", "sheet_key")
  WHERE "user_id" IS NULL;

ALTER TABLE "sheet_layout" ADD CONSTRAINT "sheet_layout_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sheet_layout" ADD CONSTRAINT "sheet_layout_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bounds, so a layout is never an arbitrary blob.
ALTER TABLE "sheet_layout" ADD CONSTRAINT "sheet_layout_key_check"
  CHECK (length("sheet_key") BETWEEN 1 AND 120);
ALTER TABLE "sheet_layout" ADD CONSTRAINT "sheet_layout_layout_check"
  CHECK (jsonb_typeof("layout") = 'object' AND pg_column_size("layout") <= 20000);

-- A person's layout belongs to a member of the layout's organization.
CREATE FUNCTION sheet_layout_same_organization() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."user_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "member" WHERE "user_id" = NEW."user_id" AND "organization_id" = NEW."organization_id"
  ) THEN
    RAISE EXCEPTION 'user % is not a member of organization %', NEW."user_id", NEW."organization_id"
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER sheet_layout_same_organization
  BEFORE INSERT OR UPDATE OF "user_id", "organization_id" ON "sheet_layout"
  FOR EACH ROW EXECUTE FUNCTION sheet_layout_same_organization();

-- Tenant isolation (see the tenancy_foundation migration)
CALL enable_tenant_rls('"sheet_layout"');
