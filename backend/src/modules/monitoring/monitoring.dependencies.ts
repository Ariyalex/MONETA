import { prometheusClient } from "../../infrastructure/prometheus/prometheus.dependencies.js";
import { monitoringTargetRepository } from "../monitoring-targets/monitoring-target.repository.js";
import { MonitoringService } from "./monitoring.service.js";

export const monitoringService = new MonitoringService(
  prometheusClient,
  monitoringTargetRepository,
);
