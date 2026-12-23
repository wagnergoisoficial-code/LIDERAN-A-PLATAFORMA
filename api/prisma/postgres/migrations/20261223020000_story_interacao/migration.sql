-- Stories: curtir e reagir, comentar (aberto, some em 24 horas) e repostar no próprio story
ALTER TABLE "stories" ADD COLUMN "sharedFromStoryId" TEXT;
ALTER TABLE "stories" ADD COLUMN "sharedFromUserId" TEXT;
ALTER TABLE "stories" ADD COLUMN "sharedFromName" TEXT;

CREATE TABLE "story_reactions" (
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "story_reactions_pkey" PRIMARY KEY ("storyId","userId","type")
);
CREATE INDEX "story_reactions_userId_idx" ON "story_reactions"("userId");
ALTER TABLE "story_reactions" ADD CONSTRAINT "story_reactions_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_reactions" ADD CONSTRAINT "story_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "story_comments" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "story_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "story_comments_storyId_createdAt_idx" ON "story_comments"("storyId", "createdAt");
CREATE INDEX "story_comments_userId_idx" ON "story_comments"("userId");
ALTER TABLE "story_comments" ADD CONSTRAINT "story_comments_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_comments" ADD CONSTRAINT "story_comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
