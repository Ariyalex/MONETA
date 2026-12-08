import { Router } from "express";
import { authenticateAiService } from "../../middlewares/authenticate-ai-service.js";
import {
  getActiveTargets,
  ingestDetectionResults,
} from "./ai-internal.controller.js";

const router = Router();

router.use(authenticateAiService);
router.get("/monitoring-targets", getActiveTargets);
router.post("/detection-results", ingestDetectionResults);

export default router;
