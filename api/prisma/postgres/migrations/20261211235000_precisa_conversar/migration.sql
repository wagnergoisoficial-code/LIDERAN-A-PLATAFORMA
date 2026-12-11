-- "Precisa conversar?": quem atende (conselheiros) e os pedidos de conversa (para o relatório do líder)
ALTER TABLE "users" ADD COLUMN "counselor" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "counsel_requests" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "churchId" TEXT NOT NULL,
    "youthId" TEXT NOT NULL,
    "counselorId" TEXT NOT NULL,

    CONSTRAINT "counsel_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "counsel_requests_churchId_createdAt_idx" ON "counsel_requests"("churchId", "createdAt");
CREATE INDEX "counsel_requests_conversationId_counselorId_idx" ON "counsel_requests"("conversationId", "counselorId");
CREATE INDEX "counsel_requests_youthId_idx" ON "counsel_requests"("youthId");
CREATE INDEX "counsel_requests_counselorId_idx" ON "counsel_requests"("counselorId");

ALTER TABLE "counsel_requests" ADD CONSTRAINT "counsel_requests_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "counsel_requests" ADD CONSTRAINT "counsel_requests_youthId_fkey" FOREIGN KEY ("youthId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "counsel_requests" ADD CONSTRAINT "counsel_requests_counselorId_fkey" FOREIGN KEY ("counselorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
