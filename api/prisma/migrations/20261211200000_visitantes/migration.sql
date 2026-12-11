-- Visitantes do culto: quem convidou ganha pontos depois de a secretaria confirmar
CREATE TABLE "visitors" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "invitedByText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "confirmedById" TEXT,
    "confirmedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invitedById" TEXT,
    "rollCallId" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "visitors_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "visitors_rollCallId_fkey" FOREIGN KEY ("rollCallId") REFERENCES "roll_calls" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "visitors_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "visitors_churchId_status_idx" ON "visitors"("churchId", "status");
CREATE INDEX "visitors_rollCallId_idx" ON "visitors"("rollCallId");
CREATE INDEX "visitors_invitedById_idx" ON "visitors"("invitedById");
