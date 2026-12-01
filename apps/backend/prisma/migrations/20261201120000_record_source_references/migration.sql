-- A record can be enriched again as the provider's data changes, and every response is kept.
DROP INDEX "record_enrichment_record_id_provider_subject_key";

ALTER TABLE "record_enrichment" ADD COLUMN "secondary_external_id" TEXT;
-- Hash of the payload: sending the same response again adds no row. Null on rows from before.
ALTER TABLE "record_enrichment" ADD COLUMN "payload_hash" TEXT;

-- A campaign (a provider's sequence) can have a payload too.
ALTER TABLE "record_enrichment" DROP CONSTRAINT "record_enrichment_subject_check";
ALTER TABLE "record_enrichment" ADD CONSTRAINT "record_enrichment_subject_check"
  CHECK ("subject" IN ('PERSON', 'ORGANIZATION', 'CAMPAIGN'));

CREATE INDEX "record_enrichment_record_current_idx" ON "record_enrichment"("record_id", "provider", "subject", "fetched_at" DESC);
CREATE INDEX "record_enrichment_external_id_idx" ON "record_enrichment"("organization_id", "provider", "subject", "external_id");
CREATE INDEX "record_enrichment_secondary_id_idx" ON "record_enrichment"("organization_id", "provider", "subject", "secondary_external_id");

-- What a source system said about a link between two records (its status and dates).
ALTER TABLE "association" ADD COLUMN "meta" JSONB;
