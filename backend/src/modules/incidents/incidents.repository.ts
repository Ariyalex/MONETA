import { prisma } from "../../config/prisma.js";
import { IncidentListQuery, IncidentStatusValue } from "./incidents.schema.js";

export class IncidentRepository {
  async findAll(query: IncidentListQuery) {
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.severity ? { severity: query.severity } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.from || query.to
        ? {
            firstSeenAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              {
                title: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
              {
                description: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
              {
                incidentType: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
              {
                targetAddress: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
              {
                targetName: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [items, totalItems] = await prisma.$transaction([
      prisma.incident.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ firstSeenAt: "desc" }, { createdAt: "desc" }],
        include: {
          target: {
            select: {
              id: true,
              name: true,
              address: true,
              probeType: true,
              isActive: true,
            },
          },
          _count: {
            select: {
              detectionResults: true,
              incidentEvents: true,
            },
          },
        },
      }),

      prisma.incident.count({
        where,
      }),
    ]);

    return {
      items,
      totalItems,
    };
  }

  async findById(id: string) {
    return prisma.incident.findUnique({
      where: {
        id,
      },
      include: {
        target: {
          select: {
            id: true,
            name: true,
            address: true,
            probeType: true,
            isActive: true,
          },
        },

        detectionResults: {
          take: 10,
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            modelName: true,
            modelVersion: true,
            isAnomaly: true,
            anomalyScore: true,
            features: true,
            windowStart: true,
            windowEnd: true,
            createdAt: true,
          },
        },

        _count: {
          select: {
            detectionResults: true,
            incidentEvents: true,
          },
        },
      },
    });
  }

  async findEvents(
    incidentId: string,
    query: {
      page: number;
      limit: number;
    },
  ) {
    const skip = (query.page - 1) * query.limit;

    const [items, totalItems] = await prisma.$transaction([
      prisma.incidentEvent.findMany({
        where: {
          incidentId,
        },
        skip,
        take: query.limit,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          actor: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      }),

      prisma.incidentEvent.count({
        where: { incidentId },
      }),
    ]);

    return {
      items,
      totalItems,
    };
  }

  // update incident status
  async updateStatus(params: {
    id: string;
    expectedStatus: IncidentStatusValue;
    newStatus: IncidentStatusValue;
    actorId: string;
    note?: string;
  }): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const updateData = {
        status: params.newStatus,
        // incident yang diresolve mendapat timestamp
        // incident yang dibuka kembali menghapus reslovedAt
        ...(params.newStatus === "RESOLVED"
          ? { resolvedAt: new Date() }
          : params.newStatus === "OPEN"
            ? { resolvedAt: null }
            : {}),
      };

      const updated = await tx.incident.updateMany({
        where: {
          id: params.id,
          status: params.expectedStatus,
        },
        data: updateData,
      });

      if (updated.count === 0) {
        return false;
      }

      await tx.incidentEvent.create({
        data: {
          incidentId: params.id,
          actorId: params.actorId,
          eventType: "STATUS_CHANGED",
          oldStatus: params.expectedStatus,
          newStatus: params.newStatus,
          note: params.note ?? null,
        },
      });

      return true;
    });
  }

  //   create incident note
  async createNote(params: {
    incidentId: string;
    actorId: string;
    note: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const incident = await tx.incident.findUnique({
        where: {
          id: params.incidentId,
        },
        select: {
          id: true,
        },
      });

      if (!incident) {
        return null;
      }

      return tx.incidentEvent.create({
        data: {
          incidentId: params.incidentId,
          actorId: params.actorId,
          eventType: "NOTE_ADDED",
          note: params.note,
        },
        include: {
          actor: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });
    });
  }
}
