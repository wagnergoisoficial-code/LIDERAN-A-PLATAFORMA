-- Reações e comentários nos vídeos (cada comunidade vê só os seus)
CREATE TABLE "video_reactions" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "videoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "video_reactions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "video_reactions_videoId_userId_type_key" ON "video_reactions"("videoId", "userId", "type");
CREATE INDEX "video_reactions_videoId_churchId_idx" ON "video_reactions"("videoId", "churchId");
ALTER TABLE "video_reactions" ADD CONSTRAINT "video_reactions_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "video_reactions" ADD CONSTRAINT "video_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "video_comments" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "videoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "video_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "video_comments_videoId_churchId_idx" ON "video_comments"("videoId", "churchId");
ALTER TABLE "video_comments" ADD CONSTRAINT "video_comments_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "video_comments" ADD CONSTRAINT "video_comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
