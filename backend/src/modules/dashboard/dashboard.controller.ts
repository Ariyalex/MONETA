import { NextFunction, Request, Response } from "express";
import { DashboardService } from "./dashboard.service.js";

export function createDashboardController(dashboardService: DashboardService) {
  return {
    async getSummary(
      _req: Request,
      res: Response,
      next: NextFunction,
    ): Promise<void> {
      try {
        const data = await dashboardService.getSummary();

        res.status(200).json({
          success: true,
          message: "Dashboard summary retrieved successfully",
          data,
        });
      } catch (error) {
        next(error);
      }
    },
  };
}
