CREATE TYPE "ConnectionPermission" AS ENUM ('read', 'read_write');
CREATE TABLE "connection" (
  "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "token_hash" TEXT NOT NULL,
  "user_id" TEXT NOT NULL, "workspace_id" TEXT NOT NULL, "project_id" TEXT,
  "permission" "ConnectionPermission" NOT NULL DEFAULT 'read',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "revoked_at" TIMESTAMP(3),
  CONSTRAINT "connection_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "connection_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "connection_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "project"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "connection_token_hash_key" ON "connection"("token_hash");
CREATE INDEX "connection_workspace_id_user_id_idx" ON "connection"("workspace_id", "user_id");
