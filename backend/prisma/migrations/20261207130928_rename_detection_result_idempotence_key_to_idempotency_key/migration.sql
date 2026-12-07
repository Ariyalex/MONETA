/*
  Warnings:

  - You are about to drop the column `idempotence_key` on the `detection_results` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[idempotency_key]` on the table `detection_results` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "detection_results_idempotence_key_key";

-- AlterTable
ALTER TABLE "detection_results" DROP COLUMN "idempotence_key",
ADD COLUMN     "idempotency_key" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "detection_results_idempotency_key_key" ON "detection_results"("idempotency_key");
