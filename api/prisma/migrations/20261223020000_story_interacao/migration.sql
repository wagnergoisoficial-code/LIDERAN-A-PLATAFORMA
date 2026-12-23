-- Stories: curtir e reagir, comentar (aberto, some em 24 horas) e repostar no próprio story
ALTER TABLE "stories" ADD COLUMN "sharedFromStoryId" TEXT;
ALTER TABLE "stories" ADD COLUMN "sharedFromUserId" TEXT;
ALTER TABLE "stories" ADD COLUMN "sharedFromName" TEXT;

CREATE TABLE "story_reactions" (
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    PRIMARY KEY ("storyId", "userId", "type"),
    CONSTRAINT "story_reactions_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "story_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "story_reactions_userId_idx" ON "story_reactions"("userId");

CREATE TABLE "story_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "text" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "story_comments_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "story_comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "story_comments_storyId_createdAt_idx" ON "story_comments"("storyId", "createdAt");
CREATE INDEX "story_comments_userId_idx" ON "story_comments"("userId");
