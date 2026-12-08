CREATE UNIQUE INDEX "CoinTransaction_profileId_episodeId_transactionType_key"
ON "CoinTransaction"("profileId", "episodeId", "transactionType");

CREATE INDEX "CoinTransaction_profileId_createdAt_idx"
ON "CoinTransaction"("profileId", "createdAt");
