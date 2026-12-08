ALTER TABLE "Profile" ADD COLUMN "dailyBonusAt" TIMESTAMP(3);
ALTER TABLE "CoinTransaction" ADD COLUMN "externalReference" TEXT;
CREATE UNIQUE INDEX "CoinTransaction_externalReference_key" ON "CoinTransaction"("externalReference");
