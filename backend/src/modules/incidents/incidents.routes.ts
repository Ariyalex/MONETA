import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import {
  addIncidentNote,
  getAllIncidents,
  getIncidentById,
  getIncidentEvents,
  updateIncidentStatus,
} from "./incidents.controller.js";

const router = Router();

router.use(authenticate);

router.get("/", getAllIncidents);
router.get("/:id/events", getIncidentEvents);
router.get("/:id", getIncidentById);
router.patch("/:id/status", updateIncidentStatus);
router.post("/:id/notes", addIncidentNote);

export default router;
