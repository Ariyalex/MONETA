import { prisma } from "../../config/prisma.js";
import { DetectionResultListQuery } from "./detection-result.schema.js";

export class DetectionResultRepository {
  async findAll(query: DetectionResultListQuery) {
    const where = {
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.incidentId ? { incidentId: query.incidentId } : {}),
      ...(typeof query.isAnomaly === "boolean"
        ? { isAnomaly: query.isAnomaly }
        : {}),
      ...(query.modelName
        ? {
            modelName: {
              contains: query.modelName,
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(query.runId ? { runId: query.runId } : {}),
      ...(query.from
        ? {
            windowEnd: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),

      ...(query.search
        ? {
            OR: [
              {
                targetName: {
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
                modelName: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
              {
                modelVersion: {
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
      prisma.detectionResult.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ windowEnd: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          targetId: true,
          incidentId: true,
          runId: true,

          // Snapshot target.
          targetName: true,
          targetAddress: true,
          targetProbeType: true,

          // Informasi model.
          modelName: true,
          modelVersion: true,

          // Hasil inference.
          isAnomaly: true,
          anomalyScore: true,
          features: true,

          windowStart: true,
          windowEnd: true,
          createdAt: true,
          target: {
            select: {
              id: true,
              name: true,
              address: true,
              probeType: true,
              isActive: true,
            },
          },

          incident: {
            select: {
              id: true,
              title: true,
              incidentType: true,
              severity: true,
              status: true,
              firstSeenAt: true,
              lastSeenAt: true,
              resolvedAt: true,
            },
          },
        },
      }),
      prisma.detectionResult.count({
        where,
      }),
    ]);
    return {
      items,
      totalItems,
    };
  }

  async findById(id: string) {
    return prisma.detectionResult.findUnique({
      where: {
        id,
      },
      select: {
        id: true,
        targetId: true,
        incidentId: true,
        runId: true,

        // Snapshot target.
        targetName: true,
        targetAddress: true,
        targetProbeType: true,

        // Informasi model.
        modelName: true,
        modelVersion: true,

        // Hasil inference.
        isAnomaly: true,
        anomalyScore: true,
        features: true,

        windowStart: true,
        windowEnd: true,
        createdAt: true,
        target: {
          select: {
            id: true,
            name: true,
            address: true,
            probeType: true,
            isActive: true,
          },
        },

        incident: {
          select: {
            id: true,
            title: true,
            incidentType: true,
            severity: true,
            status: true,
            firstSeenAt: true,
            lastSeenAt: true,
            resolvedAt: true,
          },
        },
      },
    });
  }
}
