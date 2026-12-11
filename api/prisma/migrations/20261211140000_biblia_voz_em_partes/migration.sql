-- A voz da Bíblia passa a ser gravada em partes (a primeira curta, para começar depressa).
-- Os áudios antigos tinham o capítulo inteiro numa peça só: apagam-se e voltam a gravar-se em partes.
DELETE FROM "bible_audio";

ALTER TABLE "bible_audio" ADD COLUMN "part" INTEGER NOT NULL DEFAULT 0;

DROP INDEX "bible_audio_book_chapter_voice_key";

CREATE UNIQUE INDEX "bible_audio_book_chapter_voice_part_key" ON "bible_audio"("book", "chapter", "voice", "part");
