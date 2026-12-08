import { Request, Response } from "express";
import {
  CreateMonitoringTargetInput,
  ListMonitoringTargetQuery,
  MonitoringTargetParams,
  UpdateMonitoringTargetInput,
  UpdateMonitoringTargetStatusInput,
} from "./monitoring-target.schema.js";
import { monitoringTargetService } from "./monitoring-target.service.js";
import { AppError } from "../../shared/errors/app-error.js";

export const monitoringTargetController = {
  async getAll(_req: Request, res: Response): Promise<void> {
    const query = res.locals.validateQuery as ListMonitoringTargetQuery;

    const result = await monitoringTargetService.getAll(query);

    res.status(200).json({
      success: true,
      message: "Monitoring targets retrieved successfully",
      data: result,
    });
  },

  async getById(_req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const target = await monitoringTargetService.getById(id);

    res.status(200).json({
      success: true,
      message: "Monitoring target retrieved successfully",
      data: {
        target,
      },
    });
  },

  async create(req: Request, res: Response): Promise<void> {
    if (!req.auth?.userId) {
      throw new AppError(401, "Authentication required");
    }

    const input = req.body as CreateMonitoringTargetInput;

    const createdBy = req.auth.userId;

    const target = await monitoringTargetService.create(input, createdBy);

    res.status(201).json({
      success: true,
      message: "Monitoring target created successfully",
      data: {
        target,
      },
    });
  },

  async update(req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const input = req.body as UpdateMonitoringTargetInput;

    const target = await monitoringTargetService.update(id, input);

    res.status(200).json({
      success: true,
      message: "Monitoring target updated successfully",
      data: {
        target,
      },
    });
  },

  async updateStatus(req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const input = req.body as UpdateMonitoringTargetStatusInput;

    const target = await monitoringTargetService.updateStatus(id, input);

    res.status(200).json({
      success: true,
      message: input.isActive
        ? "Monitoring target activated successfully"
        : "Monitoring target deactivated successfully",
      data: {
        target,
      },
    });
  },

  async delete(_req: Request, res: Response): Promise<void> {
    const { id } = res.locals.validateParams as MonitoringTargetParams;

    const deletedTarget = await monitoringTargetService.delete(id);

    res.status(200).json({
      success: true,
      message: "Monitoring target deleted successfully",
      data: {
        deletedTarget: {
          id: deletedTarget.id,
          name: deletedTarget.name,
          address: deletedTarget.address,
          probeType: deletedTarget.probeType,
        },
      },
    });
  },
};
