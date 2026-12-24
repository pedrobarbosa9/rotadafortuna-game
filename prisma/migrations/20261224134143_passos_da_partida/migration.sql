-- CreateTable
CREATE TABLE "GameStep" (
    "gameId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "payload" TEXT NOT NULL,

    PRIMARY KEY ("gameId", "version"),
    CONSTRAINT "GameStep_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
