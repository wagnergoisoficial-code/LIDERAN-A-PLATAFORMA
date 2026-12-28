-- Desafio do dia: "Tentei, mas não consegui" (vale menos pontos, só no desafio que a Fourux não confere)
ALTER TABLE "daily_challenge_entries" ADD COLUMN "tried" BOOLEAN NOT NULL DEFAULT false;
