-- Stories: música (biblioteca do culto ou Openverse/Jamendo com licença cc0 ou by)
ALTER TABLE "stories" ADD COLUMN "musicSource" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicId" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicTitle" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicArtist" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicUrl" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicLicense" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicLicenseUrl" TEXT;
ALTER TABLE "stories" ADD COLUMN "musicSourceUrl" TEXT;
