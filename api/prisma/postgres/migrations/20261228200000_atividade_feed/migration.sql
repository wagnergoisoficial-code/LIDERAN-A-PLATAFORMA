-- Medição de uso: última atividade de cada pessoa e o que cada uma já viu no feed
ALTER TABLE "users" ADD COLUMN "lastActiveAt" TIMESTAMP(3);

CREATE TABLE "feed_views" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "feed_views_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "feed_views_userId_kind_itemId_key" ON "feed_views"("userId", "kind", "itemId");
CREATE INDEX "feed_views_kind_itemId_idx" ON "feed_views"("kind", "itemId");
CREATE INDEX "feed_views_createdAt_idx" ON "feed_views"("createdAt");
ALTER TABLE "feed_views" ADD CONSTRAINT "feed_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ponto de partida: a última vez que a pessoa ganhou ponto (até agora não havia registro de atividade)
UPDATE "users" SET "lastActiveAt" = (SELECT MAX("createdAt") FROM "point_events" WHERE "point_events"."userId" = "users"."id");
