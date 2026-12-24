-- CreateTable
CREATE TABLE "PushTarget" (
    "playerId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,

    PRIMARY KEY ("playerId", "endpoint"),
    CONSTRAINT "PushTarget_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "RoomPlayer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
