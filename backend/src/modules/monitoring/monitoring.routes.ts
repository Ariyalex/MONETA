import { Router } from "express";

import { authenticate } from "../../middlewares/authenticate.js";
import { validateParams } from "../../middlewares/validate-params.js";
import { validateQuery } from "../../middlewares/validate-query.js";

import { monitoringTargetParamsSchema } from "../monitoring-targets/monitoring-target.schema.js";

import { monitoringHistoryQuerySchema } from "./monitoring.schema.js";

import { monitoringController } from "./monitoring.controller.js";

const router = Router();

// Seluruh endpoint monitoring membutuhkan autentikasi.
router.use(authenticate);

// Mengambil kondisi monitoring terbaru.
router.get(
  "/:id/metrics",
  validateParams(monitoringTargetParamsSchema),
  monitoringController.getMetrics,
);

// Mengambil riwayat metrik.
router.get(
  "/:id/history",
  validateParams(monitoringTargetParamsSchema),
  validateQuery(monitoringHistoryQuerySchema),
  monitoringController.getHistory,
);

export default router;
