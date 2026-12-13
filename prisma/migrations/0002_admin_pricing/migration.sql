-- CreateEnum
CREATE TYPE "PricingRuleType" AS ENUM ('BASE_RATE', 'PEAK_HOUR', 'HAPPY_HOUR', 'GROUP_PACKAGE');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('PERCENT', 'FLAT');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "gameId" TEXT,
ADD COLUMN     "groupSize" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "gameId" TEXT,
ADD COLUMN     "refundAmount" DECIMAL(10,2),
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PricingRule" ADD COLUMN     "adjustmentType" "AdjustmentType" NOT NULL DEFAULT 'PERCENT',
ADD COLUMN     "adjustmentValue" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "baseHourlyRate" DECIMAL(10,2),
ADD COLUMN     "category" "StationCategory",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "extraControllerRate" DECIMAL(10,2),
ADD COLUMN     "minHours" INTEGER,
ADD COLUMN     "minStations" INTEGER,
ADD COLUMN     "type" "PricingRuleType" NOT NULL DEFAULT 'PEAK_HOUR',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "kind" SET DEFAULT 'PEAK_HOURS',
ALTER COLUMN "multiplier" SET DEFAULT 1;

-- CreateIndex
CREATE INDEX "Booking_gameId_idx" ON "Booking"("gameId");

-- CreateIndex
CREATE INDEX "Booking_createdAt_idx" ON "Booking"("createdAt");

-- CreateIndex
CREATE INDEX "Session_gameId_idx" ON "Session"("gameId");

-- CreateIndex
CREATE INDEX "PricingRule_type_category_idx" ON "PricingRule"("type", "category");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Data: carry the existing peak/weekend multipliers over to the rate card engine.
UPDATE "PricingRule"
SET "type" = (CASE WHEN "multiplier" < 1 THEN 'HAPPY_HOUR' ELSE 'PEAK_HOUR' END)::"PricingRuleType",
    "adjustmentType" = 'PERCENT',
    "adjustmentValue" = ROUND(("multiplier" - 1) * 100, 2);
