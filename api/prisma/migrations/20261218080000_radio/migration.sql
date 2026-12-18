-- Rádio Fourux: link da transmissão e pedidos de oração e de louvor
CREATE TABLE "radio_config" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'radio',
    "name" TEXT NOT NULL DEFAULT 'Rádio Fourux',
    "streamUrl" TEXT,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "radio_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "dedication" TEXT,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "radio_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "radio_requests_status_createdAt_idx" ON "radio_requests"("status", "createdAt");
CREATE INDEX "radio_requests_userId_createdAt_idx" ON "radio_requests"("userId", "createdAt");
