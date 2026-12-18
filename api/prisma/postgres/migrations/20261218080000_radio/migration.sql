-- Rádio Fourux: link da transmissão e pedidos de oração e de louvor
CREATE TABLE "radio_config" (
    "id" TEXT NOT NULL DEFAULT 'radio',
    "name" TEXT NOT NULL DEFAULT 'Rádio Fourux',
    "streamUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "radio_config_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "radio_requests" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "dedication" TEXT,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "radio_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "radio_requests_status_createdAt_idx" ON "radio_requests"("status", "createdAt");
CREATE INDEX "radio_requests_userId_createdAt_idx" ON "radio_requests"("userId", "createdAt");
ALTER TABLE "radio_requests" ADD CONSTRAINT "radio_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
