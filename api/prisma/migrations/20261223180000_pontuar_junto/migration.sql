-- Igreja que pontua junto com outra no placar (os jovens continuam na igreja deles)
ALTER TABLE "congregations" ADD COLUMN "scoreWithId" TEXT;

-- Decisão da liderança (dez/2026): Chicopee pontua junto com a Sede
UPDATE "congregations" SET "scoreWithId" = (
  SELECT s."id" FROM "congregations" s
  WHERE s."churchId" = "congregations"."churchId" AND lower(s."name") LIKE '%sede%' AND s."id" <> "congregations"."id"
  ORDER BY s."createdAt" LIMIT 1
) WHERE lower("name") LIKE '%chicopee%';
