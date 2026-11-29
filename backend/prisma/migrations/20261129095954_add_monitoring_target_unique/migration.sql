/*
  Warnings:

  - A unique constraint covering the columns `[address,probe_type]` on the table `monitoring_targets` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "uq_monitoring_targets_address_probe_type" ON "monitoring_targets"("address", "probe_type");
