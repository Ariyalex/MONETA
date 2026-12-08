import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { validateQuery } from "../../middlewares/validate-query.js";
import {
  createMonitoringTargetSchema,
  listMonitoringTargetsQuerySchema,
  monitoringTargetParamsSchema,
  updateMonitoringTargetSchema,
  updateMonitoringTargetStatusSchema,
} from "./monitoring-target.schema.js";
import { monitoringTargetController } from "./monitoring-target.controller.js";
import { validateParams } from "../../middlewares/validate-params.js";
import { validateBody } from "../../middlewares/validate-body.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validateQuery(listMonitoringTargetsQuerySchema),
  monitoringTargetController.getAll,
);

router.post(
  "/",
  validateBody(createMonitoringTargetSchema),
  monitoringTargetController.create,
);

router.get(
  "/:id",
  validateParams(monitoringTargetParamsSchema),
  monitoringTargetController.getById,
);

router.patch(
  "/:id/status",
  validateParams(monitoringTargetParamsSchema),
  validateBody(updateMonitoringTargetStatusSchema),
  monitoringTargetController.updateStatus,
);

router.patch(
  "/:id",
  validateParams(monitoringTargetParamsSchema),
  validateBody(updateMonitoringTargetSchema),
  monitoringTargetController.update,
);

router.delete(
  "/:id",
  validateParams(monitoringTargetParamsSchema),
  monitoringTargetController.delete,
);

export default router;
