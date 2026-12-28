-- Conquista de Canaã (Jogos): a semana de disputa e a jogada de cada jovem por noite
CREATE TABLE "canaa_wars" (
    "id" TEXT NOT NULL,
    "startsOn" TEXT NOT NULL,
    "hour" INTEGER NOT NULL,
    "night" INTEGER NOT NULL DEFAULT 1,
    "sides" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "kings" TEXT NOT NULL DEFAULT '[]',
    "history" TEXT NOT NULL DEFAULT '[]',
    "repeat" BOOLEAN NOT NULL DEFAULT false,
    "winner" INTEGER,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "canaa_wars_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "canaa_wars_churchId_startsOn_key" ON "canaa_wars"("churchId", "startsOn");
CREATE INDEX "canaa_wars_finishedAt_idx" ON "canaa_wars"("finishedAt");
ALTER TABLE "canaa_wars" ADD CONSTRAINT "canaa_wars_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "canaa_moves" (
    "night" INTEGER NOT NULL,
    "side" INTEGER NOT NULL,
    "land" TEXT NOT NULL,
    "card" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "canaa_moves_pkey" PRIMARY KEY ("warId", "night", "userId")
);
CREATE INDEX "canaa_moves_userId_idx" ON "canaa_moves"("userId");
ALTER TABLE "canaa_moves" ADD CONSTRAINT "canaa_moves_warId_fkey" FOREIGN KEY ("warId") REFERENCES "canaa_wars" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "canaa_moves" ADD CONSTRAINT "canaa_moves_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
