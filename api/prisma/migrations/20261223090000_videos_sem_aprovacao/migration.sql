-- Vídeos sem aprovação: os que estavam esperando entram no ar
UPDATE "videos" SET "status" = 'approved', "reviewedAt" = CURRENT_TIMESTAMP WHERE "status" = 'pending';
