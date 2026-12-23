-- Desafio do dia (6h às 21h) e o desafio de cada jovem
CREATE TABLE "daily_challenges" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'livre',
    "title" TEXT NOT NULL,
    "text" TEXT,
    "minutes" INTEGER,
    "createdById" TEXT,
    "pushedAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "churchId" TEXT NOT NULL,

    CONSTRAINT "daily_challenges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_challenges_churchId_day_key" ON "daily_challenges"("churchId", "day");
ALTER TABLE "daily_challenges" ADD CONSTRAINT "daily_challenges_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "daily_challenge_entries" (
    "id" TEXT NOT NULL,
    "targetId" TEXT,
    "startedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "note" TEXT,
    "congregationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "daily_challenge_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_challenge_entries_challengeId_userId_key" ON "daily_challenge_entries"("challengeId", "userId");
CREATE INDEX "daily_challenge_entries_userId_idx" ON "daily_challenge_entries"("userId");
ALTER TABLE "daily_challenge_entries" ADD CONSTRAINT "daily_challenge_entries_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "daily_challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "daily_challenge_entries" ADD CONSTRAINT "daily_challenge_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
