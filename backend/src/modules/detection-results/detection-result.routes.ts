import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import {
  getAllDetectionResults,
  getDetectionResultById,
} from "./detection-result.controller.js";

const router = Router();

router.use(authenticate);

router.get("/", getAllDetectionResults);
router.get("/:id", getDetectionResultById);

export default router;
