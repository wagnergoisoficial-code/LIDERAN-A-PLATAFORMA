-- Plano de leitura da Bíblia: o plano de cada pessoa no ano e os capítulos que ela já leu. Só acrescenta: nada do que existe muda.
-- CreateTable
CREATE TABLE "bible_plans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "year" INTEGER NOT NULL,
    "kind" TEXT,
    "ntAt" DATETIME,
    "bibleAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "churchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "bible_plans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bible_readings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "year" INTEGER NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "bible_readings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "bible_plans_churchId_year_idx" ON "bible_plans"("churchId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "bible_plans_userId_year_key" ON "bible_plans"("userId", "year");

-- CreateIndex
CREATE INDEX "bible_readings_churchId_year_idx" ON "bible_readings"("churchId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "bible_readings_userId_year_book_chapter_key" ON "bible_readings"("userId", "year", "book", "chapter");
