-- Árvore da Mocidade: quem trouxe quem, resposta "Quem te trouxe?" e aparelhos de cada conta
ALTER TABLE "users" ADD COLUMN "treeOrigin" TEXT;

CREATE TABLE "tree_links" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "blockReason" TEXT,
    "confirmedAt" DATETIME,
    "goldenAt" DATETIME,
    "removedById" TEXT,
    "removedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "churchId" TEXT NOT NULL,
    "childId" TEXT,
    "parentId" TEXT,
    CONSTRAINT "tree_links_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "churches" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tree_links_childId_fkey" FOREIGN KEY ("childId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "tree_links_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "tree_links_churchId_status_idx" ON "tree_links"("churchId", "status");
CREATE INDEX "tree_links_parentId_status_idx" ON "tree_links"("parentId", "status");
CREATE INDEX "tree_links_childId_status_idx" ON "tree_links"("childId", "status");

CREATE TABLE "user_devices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    CONSTRAINT "user_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_devices_userId_deviceId_key" ON "user_devices"("userId", "deviceId");
CREATE INDEX "user_devices_deviceId_idx" ON "user_devices"("deviceId");
