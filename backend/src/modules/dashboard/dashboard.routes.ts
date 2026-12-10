import { RequestHandler, Router } from "express";
import { PrometheusClient } from "../../infrastructure/prometheus/prometheus.client.js";
import { dashboardRepository } from "./dashboard.repository.js";
import { DashboardService } from "./dashboard.service.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { createDashboardController } from "./dashboard.controller.js";

interface DashboardRouteDependencies {
  prometheusClient: Pick<PrometheusClient, "query">;
  repository?: typeof dashboardRepository;
  authenticateMiddleware?: RequestHandler;
}

export function createDashboardRoutes({
  prometheusClient,
  repository = dashboardRepository,
  authenticateMiddleware = authenticate,
}: DashboardRouteDependencies) {
  const router = Router();

  const dashboardService = new DashboardService(prometheusClient, repository);

  const dashboardController = createDashboardController(dashboardService);

  router.get(
    "/summary",
    authenticateMiddleware,
    dashboardController.getSummary,
  );

  return router;
}
