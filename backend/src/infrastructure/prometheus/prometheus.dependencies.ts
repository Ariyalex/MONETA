import { env } from "../../config/env.js";
import { PrometheusClient } from "./prometheus.client.js";

export const prometheusClient = new PrometheusClient(
  env.PROMETHEUS_URL,
  env.PROMETHEUS_TIMEOUT_MS,
);
