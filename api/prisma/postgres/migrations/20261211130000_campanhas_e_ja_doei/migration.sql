-- AlterTable
ALTER TABLE "finance_entries" ADD COLUMN "campaignId" TEXT;

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "goalCents" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donation_claims" (
    "id" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "proofMime" TEXT,
    "proofSize" INTEGER,
    "proofData" BYTEA,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "campaignId" TEXT,
    "financeEntryId" TEXT,

    CONSTRAINT "donation_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "finance_entries_campaignId_idx" ON "finance_entries"("campaignId");

-- CreateIndex
CREATE INDEX "campaigns_churchId_idx" ON "campaigns"("churchId");

-- CreateIndex
CREATE UNIQUE INDEX "donation_claims_financeEntryId_key" ON "donation_claims"("financeEntryId");

-- CreateIndex
CREATE INDEX "donation_claims_churchId_status_idx" ON "donation_claims"("churchId", "status");

-- CreateIndex
CREATE INDEX "donation_claims_userId_idx" ON "donation_claims"("userId");

-- AddForeignKey
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_claims" ADD CONSTRAINT "donation_claims_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_claims" ADD CONSTRAINT "donation_claims_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_claims" ADD CONSTRAINT "donation_claims_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "donation_claims" ADD CONSTRAINT "donation_claims_financeEntryId_fkey" FOREIGN KEY ("financeEntryId") REFERENCES "finance_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
