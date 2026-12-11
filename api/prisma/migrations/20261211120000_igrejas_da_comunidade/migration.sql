-- CreateTable
CREATE TABLE "congregations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "congregations_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "users" ADD COLUMN "congregationId" TEXT REFERENCES "congregations" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "roll_calls" ADD COLUMN "congregationId" TEXT REFERENCES "congregations" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE UNIQUE INDEX "congregations_churchId_name_key" ON "congregations"("churchId", "name");

-- CreateIndex
CREATE INDEX "users_congregationId_idx" ON "users"("congregationId");
