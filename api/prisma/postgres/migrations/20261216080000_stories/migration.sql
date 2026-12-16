-- Stories de 24 horas (foto ou texto) e quem viu cada um
CREATE TABLE "stories" (
    "id" TEXT NOT NULL,
    "imageUrl" TEXT,
    "text" TEXT,
    "bg" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "churchId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,

    CONSTRAINT "stories_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "stories_churchId_expiresAt_idx" ON "stories"("churchId", "expiresAt");
CREATE INDEX "stories_authorId_expiresAt_idx" ON "stories"("authorId", "expiresAt");
ALTER TABLE "stories" ADD CONSTRAINT "stories_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stories" ADD CONSTRAINT "stories_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "story_views" (
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "story_views_pkey" PRIMARY KEY ("storyId","userId")
);
CREATE INDEX "story_views_userId_idx" ON "story_views"("userId");
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
