-- AlterTable
ALTER TABLE "roll_calls" ADD COLUMN "congregationId" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "congregationId" TEXT;

-- CreateTable
CREATE TABLE "congregations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,

    CONSTRAINT "congregations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "congregations_churchId_name_key" ON "congregations"("churchId", "name");

-- CreateIndex
CREATE INDEX "users_congregationId_idx" ON "users"("congregationId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_congregationId_fkey" FOREIGN KEY ("congregationId") REFERENCES "congregations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roll_calls" ADD CONSTRAINT "roll_calls_congregationId_fkey" FOREIGN KEY ("congregationId") REFERENCES "congregations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "congregations" ADD CONSTRAINT "congregations_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
