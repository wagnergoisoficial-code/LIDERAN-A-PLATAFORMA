-- Pontos do campeonato das igrejas
CREATE TABLE "point_events" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "refId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "congregationId" TEXT,

    CONSTRAINT "point_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "point_events_userId_action_refId_key" ON "point_events"("userId", "action", "refId");
CREATE INDEX "point_events_churchId_day_idx" ON "point_events"("churchId", "day");
CREATE INDEX "point_events_userId_day_idx" ON "point_events"("userId", "day");
CREATE INDEX "point_events_congregationId_idx" ON "point_events"("congregationId");

ALTER TABLE "point_events" ADD CONSTRAINT "point_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "point_events" ADD CONSTRAINT "point_events_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "point_events" ADD CONSTRAINT "point_events_congregationId_fkey" FOREIGN KEY ("congregationId") REFERENCES "congregations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
