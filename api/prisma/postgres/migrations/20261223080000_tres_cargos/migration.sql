-- Até 3 cargos por jovem: a lista fica em cargoTitles (JSON); o cargo que já existia vira o 1º da lista
ALTER TABLE "users" ADD COLUMN "cargoTitles" TEXT;
UPDATE "users" SET "cargoTitles" = '["' || "cargoTitle" || '"]' WHERE "cargoTitle" IS NOT NULL;
