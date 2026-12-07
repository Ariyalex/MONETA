import { RequestHandler } from "express";
import { aiInternalService } from "./ai-internal.dependencies.js";
import { aiDetectionBatchSchema } from "./ai-internal.schema.js";

export const getActiveTargets: RequestHandler = async (_req, res, next) => {
  try {
    const targets = await aiInternalService.getActiveTargets();

    res.status(200).json({
      success: true,
      message: "Monitoring targets retrieved successfully",
      data: targets,
    });
  } catch (error) {
    next(error);
  }
};

export const ingestDetectionResults: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsed = aiDetectionBatchSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid detection result payload",
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });

      return;
    }

    const result = await aiInternalService.ingestDetectionBatch(parsed.data);

    res.status(200).json({
      success: true,
      message: "AI detection results processed successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
