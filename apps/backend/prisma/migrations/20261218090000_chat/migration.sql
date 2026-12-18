-- The durable record of a chat with the Zuko copilot. Message history lives in eve, not here;
-- this row exists so chat creation is idempotent (request_key dedupes a retried create call) and
-- so someone's own chats can be listed later.
CREATE TABLE "chat" (
    "id" BIGSERIAL NOT NULL,
    "organization_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "request_key" TEXT NOT NULL,
    "eve_session_id" TEXT,
    "title" TEXT NOT NULL DEFAULT 'New chat',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT "chat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_eve_session_id_key" ON "chat"("eve_session_id");
CREATE UNIQUE INDEX "chat_organization_id_user_id_request_key_key" ON "chat"("organization_id", "user_id", "request_key");
CREATE INDEX "chat_organization_id_user_id_created_at_idx" ON "chat"("organization_id", "user_id", "created_at" DESC);

ALTER TABLE "chat" ADD CONSTRAINT "chat_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat" ADD CONSTRAINT "chat_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat" ADD CONSTRAINT "chat_request_key_check"
  CHECK (length("request_key") BETWEEN 1 AND 200);
ALTER TABLE "chat" ADD CONSTRAINT "chat_title_check"
  CHECK (length("title") BETWEEN 1 AND 200);

-- Tenant isolation (see the tenancy_foundation migration)
CALL enable_tenant_rls('"chat"');
