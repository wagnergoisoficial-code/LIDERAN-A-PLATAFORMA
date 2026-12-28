-- Conquista de Canaã (Jogos): a semana de disputa e a jogada de cada jovem por noite
CREATE TABLE "canaa_wars" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "startsOn" TEXT NOT NULL,
    "hour" INTEGER NOT NULL,
    "night" INTEGER NOT NULL DEFAULT 1,
    "sides" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "kings" TEXT NOT NULL DEFAULT '[]',
    "history" TEXT NOT NULL DEFAULT '[]',
    "repeat" BOOLEAN NOT NULL DEFAULT false,
    "winner" INTEGER,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "canaa_wars_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "canaa_wars_churchId_startsOn_key" ON "canaa_wars"("churchId", "startsOn");
CREATE INDEX "canaa_wars_finishedAt_idx" ON "canaa_wars"("finishedAt");

CREATE TABLE "canaa_moves" (
    "night" INTEGER NOT NULL,
    "side" INTEGER NOT NULL,
    "land" TEXT NOT NULL,
    "card" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    PRIMARY KEY ("warId", "night", "userId"),
    CONSTRAINT "canaa_moves_warId_fkey" FOREIGN KEY ("warId") REFERENCES "canaa_wars" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "canaa_moves_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "canaa_moves_userId_idx" ON "canaa_moves"("userId");
