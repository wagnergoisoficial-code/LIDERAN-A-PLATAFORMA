-- Quiz da Bíblia (Jogos): rodadas e o histórico de respostas de cada jovem
CREATE TABLE "quiz_rounds" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "level" INTEGER NOT NULL,
    "items" TEXT NOT NULL,
    "results" TEXT NOT NULL DEFAULT '[]',
    "current" INTEGER NOT NULL DEFAULT 0,
    "servedAt" DATETIME,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "quiz_rounds_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "quiz_rounds_userId_createdAt_idx" ON "quiz_rounds"("userId", "createdAt");
CREATE INDEX "quiz_rounds_userId_passed_level_idx" ON "quiz_rounds"("userId", "passed", "level");

CREATE TABLE "quiz_answers" (
    "questionId" TEXT NOT NULL,
    "right" INTEGER NOT NULL DEFAULT 0,
    "wrong" INTEGER NOT NULL DEFAULT 0,
    "lastOk" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    "userId" TEXT NOT NULL,

    PRIMARY KEY ("userId", "questionId"),
    CONSTRAINT "quiz_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
