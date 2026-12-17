-- Vídeos da liderança: categorias Anúncio, Culto e Louvor; Shorts; fixar no topo; quem posta direto
ALTER TABLE "videos" ADD COLUMN "format" TEXT NOT NULL DEFAULT 'video';
ALTER TABLE "videos" ADD COLUMN "pinnedAt" TIMESTAMP(3);
ALTER TABLE "videos" ADD COLUMN "pinnedById" TEXT;
ALTER TABLE "users" ADD COLUMN "canPostVideo" BOOLEAN NOT NULL DEFAULT false;
UPDATE "videos" SET "category" = 'louvor' WHERE "category" = 'hino';
UPDATE "videos" SET "category" = 'culto' WHERE "category" IN ('pregacao', 'membro');
