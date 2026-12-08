-- DropForeignKey
ALTER TABLE "detection_results" DROP CONSTRAINT "detection_results_target_id_fkey";

-- DropForeignKey
ALTER TABLE "incidents" DROP CONSTRAINT "incidents_target_id_fkey";

-- AlterTable
ALTER TABLE "detection_results" ALTER COLUMN "target_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "incidents" ALTER COLUMN "target_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "monitoring_targets"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "detection_results" ADD CONSTRAINT "detection_results_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "monitoring_targets"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
