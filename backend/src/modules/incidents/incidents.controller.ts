import { RequestHandler } from "express";
import {
  createIncidentNoteSchema,
  incidentEventsQuerySchema,
  incidentListQuerySchema,
  incidentParamsSchema,
  updateIncidentStatusSchema,
} from "./incidents.schema.js";
import { incidentService } from "./incidents.dependencies.js";
import { AppError } from "../../shared/errors/app-error.js";

export const getAllIncidents: RequestHandler = async (req, res, next) => {
  try {
    const parsed = incidentListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid incident query parameters",
        errors: parsed.error.issues,
      });
      return;
    }

    const result = await incidentService.getAll(parsed.data);
    res.status(200).json({
      success: true,
      message: "Incidents retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getIncidentById: RequestHandler = async (req, res, next) => {
  try {
    const params = incidentParamsSchema.safeParse(req.params);

    if (!params.success) {
      res.status(400).json({
        success: false,
        message: "Invalid incident ID",
        errors: params.error.issues,
      });
      return;
    }
    const incident = await incidentService.getById(params.data.id);
    res.status(200).json({
      success: true,
      message: "Incident retrieved successfully",
      data: incident,
    });
  } catch (error) {
    next(error);
  }
};

export const getIncidentEvents: RequestHandler = async (req, res, next) => {
  try {
    const params = incidentParamsSchema.safeParse(req.params);
    const query = incidentEventsQuerySchema.safeParse(req.query);

    if (!params.success || !query.success) {
      res.status(400).json({
        success: false,
        message: "Invalid incident event request",
        errors: [
          ...(params.success ? [] : params.error.issues),
          ...(query.success ? [] : query.error.issues),
        ],
      });
      return;
    }

    const events = await incidentService.getEvents(params.data.id, query.data);

    res.status(200).json({
      success: true,
      message: "Incident events retrieved successfully",
      data: events,
    });
  } catch (error) {
    next(error);
  }
};

export const updateIncidentStatus: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AppError(401, "Authentication required");
    }

    const params = incidentParamsSchema.safeParse(req.params);
    const body = updateIncidentStatusSchema.safeParse(req.body);

    if (!params.success || !body.success) {
      res.status(400).json({
        success: false,
        message: "invalid incident status request",
        errors: [
          ...(params.success ? [] : params.error.issues),
          ...(body.success ? [] : body.error.issues),
        ],
      });
      return;
    }

    const actorId = req.auth.userId;
    const result = await incidentService.updateStatus(
      params.data.id,
      actorId,
      body.data,
    );

    res.status(200).json({
      success: true,
      message: result.changed
        ? "Incident status updated successfully"
        : "Incident already has the requested status",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const addIncidentNote: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth?.userId) {
      throw new AppError(401, "Authentication required");
    }

    const params = incidentParamsSchema.safeParse(req.params);
    const body = createIncidentNoteSchema.safeParse(req.body);

    if (!params.success || !body.success) {
      res.status(400).json({
        success: false,
        message: "Invalid incident note request",
        errors: [
          ...(params.success ? [] : params.error.issues),
          ...(body.success ? [] : body.error.issues),
        ],
      });
      return;
    }

    const actorId = req.auth.userId;
    const event = await incidentService.addNote(
      params.data.id,
      actorId,
      body.data.note,
    );
    res.status(201).json({
      success: true,
      message: "Incident note added successfully",
      data: event,
    });
  } catch (error) {
    next(error);
  }
};
