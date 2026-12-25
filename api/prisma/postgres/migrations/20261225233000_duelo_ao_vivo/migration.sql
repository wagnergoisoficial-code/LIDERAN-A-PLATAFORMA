-- Duelo de igrejas ao vivo (Jogos): o duelo, quem joga e as respostas
CREATE TABLE "duels" (
    "id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "cuts" TEXT NOT NULL DEFAULT '{}',
    "teamA" TEXT NOT NULL,
    "teamAName" TEXT NOT NULL,
    "teamB" TEXT,
    "teamBName" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "scoreA" INTEGER NOT NULL DEFAULT 0,
    "scoreB" INTEGER NOT NULL DEFAULT 0,
    "winner" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hostId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "duels_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "duels_churchId_createdAt_idx" ON "duels"("churchId", "createdAt");
ALTER TABLE "duels" ADD CONSTRAINT "duels_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "duel_players" (
    "side" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "right" INTEGER NOT NULL DEFAULT 0,
    "answered" INTEGER NOT NULL DEFAULT 0,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "duel_players_pkey" PRIMARY KEY ("duelId", "userId")
);
CREATE INDEX "duel_players_userId_idx" ON "duel_players"("userId");
ALTER TABLE "duel_players" ADD CONSTRAINT "duel_players_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "duels" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "duel_players" ADD CONSTRAINT "duel_players_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "duel_answers" (
    "index" INTEGER NOT NULL,
    "choice" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "ms" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "duel_answers_pkey" PRIMARY KEY ("duelId", "index", "userId")
);
CREATE INDEX "duel_answers_userId_idx" ON "duel_answers"("userId");
ALTER TABLE "duel_answers" ADD CONSTRAINT "duel_answers_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "duels" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "duel_answers" ADD CONSTRAINT "duel_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
