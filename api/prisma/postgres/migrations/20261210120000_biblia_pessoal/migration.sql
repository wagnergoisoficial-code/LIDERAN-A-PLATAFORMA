-- CreateTable
CREATE TABLE "bible_marks" (
    "id" TEXT NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,
    "verse" INTEGER NOT NULL,
    "color" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "bible_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bible_audio" (
    "id" TEXT NOT NULL,
    "book" TEXT NOT NULL,
    "chapter" INTEGER NOT NULL,
    "voice" TEXT NOT NULL,
    "chars" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bible_audio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bible_tts_usage" (
    "month" TEXT NOT NULL,
    "chars" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bible_tts_usage_pkey" PRIMARY KEY ("month")
);

-- CreateIndex
CREATE INDEX "bible_marks_userId_updatedAt_idx" ON "bible_marks"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "bible_marks_userId_book_chapter_verse_key" ON "bible_marks"("userId", "book", "chapter", "verse");

-- CreateIndex
CREATE INDEX "bible_audio_lastUsedAt_idx" ON "bible_audio"("lastUsedAt");

-- CreateIndex
CREATE UNIQUE INDEX "bible_audio_book_chapter_voice_key" ON "bible_audio"("book", "chapter", "voice");

-- AddForeignKey
ALTER TABLE "bible_marks" ADD CONSTRAINT "bible_marks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
