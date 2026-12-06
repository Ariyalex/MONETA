import { PrometheusTargetSyncService } from "../../infrastructure/prometheus/prometheus-target-sync.service.js";
import { monitoringTargetRepository } from "./monitoring-target.repository.js";

export const prometheusTargetSyncService = new PrometheusTargetSyncService(
  () => monitoringTargetRepository.findAllActiveForSync(),
  process.env.TARGETS_DIR ?? "/app/targets",
);
