-- Aviso de retorno: quando cada pessoa recebeu o último (no máximo um a cada 7 dias)
ALTER TABLE "users" ADD COLUMN "returnPushAt" TIMESTAMP(3);
