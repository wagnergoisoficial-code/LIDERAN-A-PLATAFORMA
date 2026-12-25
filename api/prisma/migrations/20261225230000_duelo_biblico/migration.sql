-- Duelo bíblico: um jovem desafia outro, mesmas 10 perguntas para os dois
CREATE TABLE "quiz_duels" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "deadline" DATETIME NOT NULL,
    "acceptedAt" DATETIME,
    "finishedAt" DATETIME,
    "winnerId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "challengerId" TEXT NOT NULL,
    "opponentId" TEXT NOT NULL,
    CONSTRAINT "quiz_duels_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "quiz_duels_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "quiz_duels_challengerId_createdAt_idx" ON "quiz_duels"("challengerId", "createdAt");
CREATE INDEX "quiz_duels_opponentId_status_idx" ON "quiz_duels"("opponentId", "status");
CREATE INDEX "quiz_duels_status_deadline_idx" ON "quiz_duels"("status", "deadline");

-- A rodada de cada jogador no duelo
ALTER TABLE "quiz_rounds" ADD COLUMN "duelId" TEXT REFERENCES "quiz_duels" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "quiz_rounds_duelId_userId_key" ON "quiz_rounds"("duelId", "userId");
