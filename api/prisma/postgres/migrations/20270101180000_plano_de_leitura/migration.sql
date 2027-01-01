-- Plano de leitura da Bíblia: o plano de cada pessoa no ano e os capítulos que ela já leu. Só acrescenta: nada do que existe muda.
-- CreateTable
CREATE TABLE "bible_plans" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" TEXT,
    "ntAt" TIMESTAMP(3),
    "bibleAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "churchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "bible_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bible_readings" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "bible_readings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bible_plans_churchId_year_idx" ON "bible_plans"("churchId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "bible_plans_userId_year_key" ON "bible_plans"("userId", "year");

-- CreateIndex
CREATE INDEX "bible_readings_churchId_year_idx" ON "bible_readings"("churchId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "bible_readings_userId_year_book_chapter_key" ON "bible_readings"("userId", "year", "book", "chapter");

-- AddForeignKey
ALTER TABLE "bible_plans" ADD CONSTRAINT "bible_plans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bible_readings" ADD CONSTRAINT "bible_readings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
