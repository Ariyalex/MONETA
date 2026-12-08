import type { Request, Response } from "express";

import type { MonitoringTargetParams } from "../monitoring-targets/monitoring-target.schema.js";

import type { MonitoringHistoryQuery } from "./monitoring.schema.js";

import { monitoringService } from "./monitoring.dependencies.js";

export const monitoringController = {
  // Mengambil kondisi monitoring terbaru untuk satu target.
  async getMetrics(_req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const result = await monitoringService.getMetrics(id);

    res.status(200).json({
      success: true,
      message: "Monitoring metrics retrieved successfully",
      data: result,
    });
  },

  // Mengambil riwayat monitoring berdasarkan rentang waktu.
  async getHistory(_req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const query = res.locals.validateQuery as MonitoringHistoryQuery;

    const result = await monitoringService.getHistory(id, query);

    res.status(200).json({
      success: true,
      message: "Monitoring history retrieved successfully",
      data: result,
    });
  },
};
