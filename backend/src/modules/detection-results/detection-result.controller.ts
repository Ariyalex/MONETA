import { RequestHandler } from "express";
import {
  detectionResultListQuerySchema,
  detectionResultParamsSchema,
} from "./detection-result.schema.js";
import { detectionResultService } from "./detection-result.dependencies.js";

export const getAllDetectionResults: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsed = detectionResultListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid detection result query parameters",
        errors: parsed.error.issues,
      });
      return;
    }

    const result = await detectionResultService.getAll(parsed.data);
    res.status(200).json({
      success: true,
      message: "Detection results retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getDetectionResultById: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsed = detectionResultParamsSchema.safeParse(req.params);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid detection result ID",
        errors: parsed.error.issues,
      });
      return;
    }

    const result = await detectionResultService.getById(parsed.data.id);
    res.status(200).json({
      success: true,
      message: "Detection result retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
