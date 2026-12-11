-- Palavra profética: mensagem especial no PV, com versículo opcional
ALTER TABLE "direct_messages" ADD COLUMN "kind" TEXT;
ALTER TABLE "direct_messages" ADD COLUMN "verseRef" TEXT;
ALTER TABLE "direct_messages" ADD COLUMN "verseText" TEXT;
