-- Chama Viva: duplas, dias fechados da dupla e missões diárias
CREATE TABLE "flame_pairs" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "runStart" TEXT,
    "evaluatedUntil" TEXT,
    "count" INTEGER NOT NULL DEFAULT 0,
    "record" INTEGER NOT NULL DEFAULT 0,
    "outDay" TEXT,
    "outCount" INTEGER,
    "acceptedAt" TIMESTAMP(3),
    "endedById" TEXT,
    "endedAt" TIMESTAMP(3),
    "cooldownDay" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "churchId" TEXT NOT NULL,
    "inviterId" TEXT NOT NULL,
    "inviteeId" TEXT NOT NULL,

    CONSTRAINT "flame_pairs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "flame_days" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "pairId" TEXT NOT NULL,

    CONSTRAINT "flame_days_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "flame_missions" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "verseAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "nudges" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT NOT NULL,

    CONSTRAINT "flame_missions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "flame_pairs_churchId_status_idx" ON "flame_pairs"("churchId", "status");
CREATE INDEX "flame_pairs_inviterId_status_idx" ON "flame_pairs"("inviterId", "status");
CREATE INDEX "flame_pairs_inviteeId_status_idx" ON "flame_pairs"("inviteeId", "status");
CREATE UNIQUE INDEX "flame_days_pairId_day_key" ON "flame_days"("pairId", "day");
CREATE UNIQUE INDEX "flame_missions_userId_day_key" ON "flame_missions"("userId", "day");
CREATE INDEX "flame_missions_day_idx" ON "flame_missions"("day");

ALTER TABLE "flame_pairs" ADD CONSTRAINT "flame_pairs_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flame_pairs" ADD CONSTRAINT "flame_pairs_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flame_pairs" ADD CONSTRAINT "flame_pairs_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flame_days" ADD CONSTRAINT "flame_days_pairId_fkey" FOREIGN KEY ("pairId") REFERENCES "flame_pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flame_missions" ADD CONSTRAINT "flame_missions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
