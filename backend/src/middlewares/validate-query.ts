import { RequestHandler } from "express";
import z from "zod";

export const validateQuery = <T extends z.ZodType>(
  schema: T,
): RequestHandler => {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    res.locals.validateQuery = result.data;
    next();
  };
};
