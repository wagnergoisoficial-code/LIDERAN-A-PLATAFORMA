-- QR fixo na porta de cada igreja: o local da igreja (a presença só vale perto dele)
ALTER TABLE "congregations" ADD COLUMN "latitude" REAL;
ALTER TABLE "congregations" ADD COLUMN "longitude" REAL;
ALTER TABLE "congregations" ADD COLUMN "locationSetAt" DATETIME;
ALTER TABLE "congregations" ADD COLUMN "locationSetById" TEXT;
