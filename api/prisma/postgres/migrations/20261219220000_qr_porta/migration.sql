-- QR fixo na porta de cada igreja: o local da igreja (a presença só vale perto dele)
ALTER TABLE "congregations" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "congregations" ADD COLUMN "longitude" DOUBLE PRECISION;
ALTER TABLE "congregations" ADD COLUMN "locationSetAt" TIMESTAMP(3);
ALTER TABLE "congregations" ADD COLUMN "locationSetById" TEXT;
