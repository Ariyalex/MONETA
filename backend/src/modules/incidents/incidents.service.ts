import { AppError } from "../../shared/errors/app-error.js";
import { IncidentRepository } from "./incidents.repository.js";
import {
  IncidentEventsQuery,
  IncidentListQuery,
  IncidentStatusValue,
} from "./incidents.schema.js";

export class IncidentService {
  constructor(private readonly incidentRepository: IncidentRepository) {}

  private readonly allowedTransactions: Record<
    IncidentStatusValue,
    IncidentStatusValue[]
  > = {
    OPEN: ["INVESTIGATING", "RESOLVED", "IGNORED"],
    INVESTIGATING: ["OPEN", "RESOLVED", "IGNORED"],
    RESOLVED: ["OPEN"],
    IGNORED: ["OPEN"],
  };

  private mapTarget(incident: {
    targetId: string | null;
    targetName: string | null;
    targetAddress: string | null;
    targetProbeType: string | null;
    target: {
      id: string;
      name: string;
      address: string;
      probeType: string;
      isActive: boolean;
    } | null;
  }) {
    if (incident.target) {
      return incident.target;
    }

    if (incident.targetName || incident.targetAddress) {
      return {
        id: incident.targetId,
        name: incident.targetName,
        address: incident.targetAddress,
        probeType: incident.targetProbeType,
        isActive: null,
      };
    }
    return null;
  }

  //   get all incident
  async getAll(query: IncidentListQuery) {
    const { items, totalItems } = await this.incidentRepository.findAll(query);

    return {
      items: items.map((incident) => ({
        ...incident,
        target: this.mapTarget(incident),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.ceil(totalItems / query.limit),
      },
    };
  }

  async getById(id: string) {
    const incident = await this.incidentRepository.findById(id);

    if (!incident) {
      throw new AppError(404, "Incident not found");
    }
    return {
      ...incident,
      target: this.mapTarget(incident),
    };
  }

  async getEvents(incidentId: string, query: IncidentEventsQuery) {
    const incident = await this.incidentRepository.findById(incidentId);

    if (!incident) {
      throw new AppError(404, "Incident not found");
    }

    const { items, totalItems } = await this.incidentRepository.findEvents(
      incidentId,
      query,
    );

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.ceil(totalItems / query.limit),
      },
    };
  }

  //   update incident status
  async updateStatus(
    id: string,
    actorId: string,
    input: {
      status: IncidentStatusValue;
      note?: string;
    },
  ) {
    const incident = await this.incidentRepository.findById(id);

    if (!incident) {
      throw new AppError(404, "Incident not found");
    }

    if (incident.status === input.status) {
      return {
        changed: false,
        incident: {
          ...incident,
          target: this.mapTarget(incident),
        },
      };
    }

    const allowedStatuses = this.allowedTransactions[incident.status];

    if (!allowedStatuses.includes(input.status)) {
      throw new AppError(
        409,
        `Invalid incident status transaction: ${incident.status} -> ${input.status}`,
      );
    }

    const updated = await this.incidentRepository.updateStatus({
      id,
      expectedStatus: incident.status,
      newStatus: input.status,
      actorId,
      note: input.note,
    });

    if (!updated) {
      throw new AppError(
        409,
        "Incident status has been modified by another request",
      );
    }

    return {
      changed: true,
      incident: await this.getById(id),
    };
  }

  async addNote(incidentId: string, actorId: string, note: string) {
    const event = await this.incidentRepository.createNote({
      incidentId,
      actorId,
      note,
    });

    if (!event) {
      throw new AppError(404, "Incident not found");
    }
    return event;
  }
}
