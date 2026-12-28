-- Conquista de Canaã: a partida entre jovens da mesma igreja corre ao lado da semana entre as igrejas
ALTER TABLE "canaa_wars" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'igrejas';
DROP INDEX "canaa_wars_churchId_startsOn_key";
CREATE UNIQUE INDEX "canaa_wars_churchId_scope_startsOn_key" ON "canaa_wars"("churchId", "scope", "startsOn");

CREATE TABLE "canaa_players" (
    "scope" TEXT NOT NULL,
    "warId" TEXT NOT NULL DEFAULT '',
    "side" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "canaa_players_pkey" PRIMARY KEY ("scope", "warId", "userId")
);
ALTER TABLE "canaa_players" ADD CONSTRAINT "canaa_players_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "canaa_players_warId_idx" ON "canaa_players"("warId");
CREATE INDEX "canaa_players_userId_idx" ON "canaa_players"("userId");
