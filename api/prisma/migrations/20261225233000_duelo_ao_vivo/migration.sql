-- Duelo de igrejas ao vivo (Jogos): o duelo, quem joga e as respostas
CREATE TABLE "duels" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "cuts" TEXT NOT NULL DEFAULT '{}',
    "teamA" TEXT NOT NULL,
    "teamAName" TEXT NOT NULL,
    "teamB" TEXT,
    "teamBName" TEXT,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "scoreA" INTEGER NOT NULL DEFAULT 0,
    "scoreB" INTEGER NOT NULL DEFAULT 0,
    "winner" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hostId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "duels_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "duels_churchId_createdAt_idx" ON "duels"("churchId", "createdAt");

CREATE TABLE "duel_players" (
    "side" TEXT NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "right" INTEGER NOT NULL DEFAULT 0,
    "answered" INTEGER NOT NULL DEFAULT 0,
    "seenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    PRIMARY KEY ("duelId", "userId"),
    CONSTRAINT "duel_players_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "duels" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "duel_players_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "duel_players_userId_idx" ON "duel_players"("userId");

CREATE TABLE "duel_answers" (
    "index" INTEGER NOT NULL,
    "choice" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "ms" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    PRIMARY KEY ("duelId", "index", "userId"),
    CONSTRAINT "duel_answers_duelId_fkey" FOREIGN KEY ("duelId") REFERENCES "duels" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "duel_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "duel_answers_userId_idx" ON "duel_answers"("userId");
