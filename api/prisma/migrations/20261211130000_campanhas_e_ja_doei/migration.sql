-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "goalCents" INTEGER NOT NULL,
    "endsAt" DATETIME,
    "closedAt" DATETIME,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "campaigns_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "finance_entries" ADD COLUMN "campaignId" TEXT REFERENCES "campaigns" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "donation_claims" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "proofMime" TEXT,
    "proofSize" INTEGER,
    "proofData" BLOB,
    "reviewedById" TEXT,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "campaignId" TEXT,
    "financeEntryId" TEXT,
    CONSTRAINT "donation_claims_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "donation_claims_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "donation_claims_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "donation_claims_financeEntryId_fkey" FOREIGN KEY ("financeEntryId") REFERENCES "finance_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "campaigns_churchId_idx" ON "campaigns"("churchId");

-- CreateIndex
CREATE INDEX "finance_entries_campaignId_idx" ON "finance_entries"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "donation_claims_financeEntryId_key" ON "donation_claims"("financeEntryId");

-- CreateIndex
CREATE INDEX "donation_claims_churchId_status_idx" ON "donation_claims"("churchId", "status");

-- CreateIndex
CREATE INDEX "donation_claims_userId_idx" ON "donation_claims"("userId");
