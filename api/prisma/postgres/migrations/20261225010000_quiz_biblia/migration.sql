-- Quiz da Bíblia (Jogos): rodadas e o histórico de respostas de cada jovem
CREATE TABLE "quiz_rounds" (
    "id" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "results" TEXT NOT NULL DEFAULT '[]',
    "current" INTEGER NOT NULL DEFAULT 0,
    "servedAt" TIMESTAMP(3),
    "correct" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "quiz_rounds_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "quiz_rounds_userId_createdAt_idx" ON "quiz_rounds"("userId", "createdAt");
CREATE INDEX "quiz_rounds_userId_passed_level_idx" ON "quiz_rounds"("userId", "passed", "level");
ALTER TABLE "quiz_rounds" ADD CONSTRAINT "quiz_rounds_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "quiz_answers" (
    "questionId" TEXT NOT NULL,
    "right" INTEGER NOT NULL DEFAULT 0,
    "wrong" INTEGER NOT NULL DEFAULT 0,
    "lastOk" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "quiz_answers_pkey" PRIMARY KEY ("userId","questionId")
);
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
