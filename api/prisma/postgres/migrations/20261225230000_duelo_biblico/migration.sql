-- Duelo bíblico: um jovem desafia outro, mesmas 10 perguntas para os dois
CREATE TABLE "quiz_duels" (
    "id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "deadline" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "winnerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "challengerId" TEXT NOT NULL,
    "opponentId" TEXT NOT NULL,
    CONSTRAINT "quiz_duels_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "quiz_duels_challengerId_createdAt_idx" ON "quiz_duels"("challengerId", "createdAt");
CREATE INDEX "quiz_duels_opponentId_status_idx" ON "quiz_duels"("opponentId", "status");
CREATE INDEX "quiz_duels_status_deadline_idx" ON "quiz_duels"("status", "deadline");
ALTER TABLE "quiz_duels" ADD CONSTRAINT "quiz_duels_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quiz_duels" ADD CONSTRAINT "quiz_duels_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A rodada de cada jogador no duelo
ALTER TABLE "quiz_rounds" ADD COLUMN "duelId" TEXT;
CREATE UNIQUE INDEX "quiz_rounds_duelId_userId_key" ON "quiz_rounds"("duelId", "userId");
ALTER TABLE "quiz_rounds" ADD CONSTRAINT "quiz_rounds_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "quiz_duels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
