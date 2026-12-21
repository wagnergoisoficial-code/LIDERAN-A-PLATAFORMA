-- Vídeo enviado direto do celular (guardado no Spaces): capa e tamanho
ALTER TABLE "videos" ADD COLUMN "thumbnailKey" TEXT;
ALTER TABLE "videos" ADD COLUMN "fileSize" INTEGER;
