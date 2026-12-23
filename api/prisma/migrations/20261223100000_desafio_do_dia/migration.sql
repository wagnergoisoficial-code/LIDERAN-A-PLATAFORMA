-- Desafio do dia (6h às 21h) e o desafio de cada jovem
CREATE TABLE "daily_challenges" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "day" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'livre',
    "title" TEXT NOT NULL,
    "text" TEXT,
    "minutes" INTEGER,
    "createdById" TEXT,
    "pushedAt" DATETIME,
    "remindedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "daily_challenges_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "daily_challenges_churchId_day_key" ON "daily_challenges"("churchId", "day");

CREATE TABLE "daily_challenge_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "targetId" TEXT,
    "startedAt" DATETIME,
    "doneAt" DATETIME,
    "note" TEXT,
    "congregationId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "daily_challenge_entries_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "daily_challenges" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "daily_challenge_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "daily_challenge_entries_challengeId_userId_key" ON "daily_challenge_entries"("challengeId", "userId");
CREATE INDEX "daily_challenge_entries_userId_idx" ON "daily_challenge_entries"("userId");
