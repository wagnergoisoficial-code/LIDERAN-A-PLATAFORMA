-- Etapa 3 da interação: oração anônima, pergunta do dia e palavra-código da live
ALTER TABLE "prayer_requests" ADD COLUMN "anonymous" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "daily_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "day" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "options" TEXT NOT NULL,
    "answerIndex" INTEGER,
    "reference" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "daily_questions_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "daily_questions_churchId_day_key" ON "daily_questions"("churchId", "day");

CREATE TABLE "daily_answers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "option" INTEGER NOT NULL,
    "congregationId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "questionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "daily_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "daily_questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "daily_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "daily_answers_questionId_userId_key" ON "daily_answers"("questionId", "userId");
CREATE INDEX "daily_answers_userId_idx" ON "daily_answers"("userId");

CREATE TABLE "live_codes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "title" TEXT,
    "link" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "live_codes_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "live_codes_churchId_expiresAt_idx" ON "live_codes"("churchId", "expiresAt");

CREATE TABLE "live_code_claims" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liveCodeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "live_code_claims_liveCodeId_fkey" FOREIGN KEY ("liveCodeId") REFERENCES "live_codes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "live_code_claims_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "live_code_claims_liveCodeId_userId_key" ON "live_code_claims"("liveCodeId", "userId");
CREATE INDEX "live_code_claims_userId_idx" ON "live_code_claims"("userId");
