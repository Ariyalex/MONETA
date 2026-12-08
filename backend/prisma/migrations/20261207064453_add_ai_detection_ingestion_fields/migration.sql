/*
  Warnings:

  - A unique constraint covering the columns `[idempotence_key]` on the table `detection_results` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "IncidentEventType" ADD VALUE 'SEVERITY_CHANGED';

-- AlterTable
ALTER TABLE "detection_results" ADD COLUMN     "idempotence_key" VARCHAR(100),
ADD COLUMN     "run_id" UUID,
ADD COLUMN     "target_address" VARCHAR(255),
ADD COLUMN     "target_name" VARCHAR(100),
ADD COLUMN     "target_probe_type" "ProbeType";

-- AlterTable
ALTER TABLE "incident_events" ADD COLUMN     "new_severity" "SeverityType",
ADD COLUMN     "old_severity" "SeverityType";

-- AlterTable
ALTER TABLE "incidents" ADD COLUMN     "probe_type" "ProbeType",
ADD COLUMN     "target_address" VARCHAR(255),
ADD COLUMN     "target_name" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "detection_results_idempotence_key_key" ON "detection_results"("idempotence_key");

-- CreateIndex
CREATE INDEX "detection_results_run_id_idx" ON "detection_results"("run_id");

-- CreateIndex
CREATE INDEX "detection_results_target_id_created_at_idx" ON "detection_results"("target_id", "created_at");
