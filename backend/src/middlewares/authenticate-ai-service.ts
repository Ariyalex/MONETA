import { RequestHandler } from "express";
import { env } from "../config/env.js";
import { timingSafeEqual } from "node:crypto";

export const authenticateAiService: RequestHandler = (req, res, next) => {
  const authorization = req.header("authorization");
  const [scheme, token] = authorization?.split(" ") ?? [];
  const expectedToken = env.AI_SERVICE_TOKEN;

  if (scheme !== "Bearer" || !token) {
    res.status(401).json({
      success: false,
      message: "Ai Service authentication required",
    });
    return;
  }

  const receivedBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expectedToken);

  const isValid =
    receivedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(receivedBuffer, expectedBuffer);

  if (!isValid) {
    res.status(401).json({
      success: false,
      message: "Invalid AI service credentials",
    });
    return;
  }

  next();
};
