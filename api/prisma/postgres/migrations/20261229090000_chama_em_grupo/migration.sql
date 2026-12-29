-- Chama Viva em grupo: até 4 pessoas na mesma chama. Só acrescenta: as tabelas de hoje ficam como estão.
ALTER TABLE "flame_days" ADD COLUMN "missed" TEXT;

CREATE TABLE "flame_members" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "seat" INTEGER,
    "activeUserId" TEXT,
    "fromDay" TEXT,
    "base" INTEGER NOT NULL DEFAULT 0,
    "record" INTEGER NOT NULL DEFAULT 0,
    "cooldownDay" TEXT,
    "invitedById" TEXT,
    "joinedAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pairId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "flame_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "flame_members_activeUserId_key" ON "flame_members"("activeUserId");
CREATE UNIQUE INDEX "flame_members_pairId_seat_key" ON "flame_members"("pairId", "seat");
CREATE INDEX "flame_members_pairId_status_idx" ON "flame_members"("pairId", "status");
CREATE INDEX "flame_members_userId_status_idx" ON "flame_members"("userId", "status");

ALTER TABLE "flame_members" ADD CONSTRAINT "flame_members_pairId_fkey" FOREIGN KEY ("pairId") REFERENCES "flame_pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "flame_members" ADD CONSTRAINT "flame_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- As duplas que já existem (ativas e encerradas) passam a ter os seus dois membros, com o recorde da dupla.
-- Nada muda nas duplas: dias, recorde, folga e histórico ficam como estão. Os convites à espera também.
-- activeUserId: uma chama por pessoa (se alguém estivesse em duas, fica a mais antiga)
INSERT INTO "flame_members" ("id", "status", "seat", "activeUserId", "fromDay", "base", "record", "joinedAt", "leftAt", "createdAt", "pairId", "userId")
SELECT
    'fm_' || p."id" || '_' || side."seat",
    CASE WHEN p."status" = 'active' THEN 'active' ELSE 'left' END,
    CASE WHEN p."status" = 'active' THEN side."seat" END,
    CASE WHEN p."status" = 'active' AND NOT EXISTS (
        SELECT 1 FROM "flame_pairs" q
        WHERE q."status" = 'active' AND q."id" <> p."id"
          AND (CASE WHEN side."seat" = 1 THEN p."inviterId" ELSE p."inviteeId" END) IN (q."inviterId", q."inviteeId")
          AND (q."createdAt" < p."createdAt" OR (q."createdAt" = p."createdAt" AND q."id" < p."id"))
    ) THEN (CASE WHEN side."seat" = 1 THEN p."inviterId" ELSE p."inviteeId" END) END,
    p."runStart",
    0,
    p."record",
    p."acceptedAt",
    p."endedAt",
    p."createdAt",
    p."id",
    CASE WHEN side."seat" = 1 THEN p."inviterId" ELSE p."inviteeId" END
FROM "flame_pairs" p
CROSS JOIN (SELECT 1 AS "seat" UNION ALL SELECT 2) side
WHERE p."status" IN ('active', 'ended');
