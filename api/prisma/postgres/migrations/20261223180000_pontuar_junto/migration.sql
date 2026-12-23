-- Igreja que pontua junto com outra no placar (os jovens continuam na igreja deles)
ALTER TABLE "congregations" ADD COLUMN "scoreWithId" TEXT;

-- Decisão da liderança (dez/2026): Chicopee pontua junto com a Sede
UPDATE "congregations" c SET "scoreWithId" = (
  SELECT s."id" FROM "congregations" s
  WHERE s."churchId" = c."churchId" AND s."name" ILIKE '%sede%' AND s."id" <> c."id"
  ORDER BY s."createdAt" LIMIT 1
) WHERE c."name" ILIKE '%chicopee%';
