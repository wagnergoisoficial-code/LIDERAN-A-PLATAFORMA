-- Vértice (conselho jovem): selo no devocional, ideias com votação e post especial no topo do feed
ALTER TABLE "devotionals" ADD COLUMN "seal" TEXT;

CREATE TABLE "ideas" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "decisionNote" TEXT,
    "decidedAt" DATETIME,
    "votingEndsAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "ideas_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ideas_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ideas_churchId_createdAt_idx" ON "ideas"("churchId", "createdAt");
CREATE INDEX "ideas_createdById_idx" ON "ideas"("createdById");

CREATE TABLE "idea_votes" (
    "ideaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "value" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("ideaId", "userId"),
    CONSTRAINT "idea_votes_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "idea_votes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idea_votes_userId_idx" ON "idea_votes"("userId");

CREATE TABLE "vertice_highlights" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "content" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    CONSTRAINT "vertice_highlights_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vertice_highlights_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vertice_highlights_churchId_expiresAt_idx" ON "vertice_highlights"("churchId", "expiresAt");
