import { prisma } from "../../config/prisma.js";

export const dashboardRepository = {
  async getIncidentSummary() {
    const [total, statusGroups, severityGroups, recent] = await Promise.all([
      prisma.incident.count(),
      prisma.incident.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),

      prisma.incident.groupBy({
        by: ["severity"],
        _count: {
          _all: true,
        },
      }),

      prisma.incident.findMany({
        take: 5,
        orderBy: {
          lastSeenAt: "desc",
        },
        select: {
          id: true,
          targetId: true,
          targetName: true,
          targetAddress: true,
          title: true,
          incidentType: true,
          severity: true,
          status: true,
          firstSeenAt: true,
          lastSeenAt: true,
        },
      }),
    ]);

    const byStatus = {
      OPEN: 0,
      INVESTIGATING: 0,
      RESOLVED: 0,
      IGNORED: 0,
    };

    for (const item of statusGroups) {
      byStatus[item.status] = item._count._all;
    }

    const bySeverity = {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };

    for (const item of severityGroups) {
      bySeverity[item.severity] = item._count._all;
    }

    return {
      total,
      byStatus,
      bySeverity,
      recent,
    };
  },

  async getDetectionSummary(since: Date) {
    const where = {
      createdAt: {
        gte: since,
      },
    };

    const [total, anomalyGroups, recent] = await Promise.all([
      prisma.detectionResult.count({
        where,
      }),
      prisma.detectionResult.groupBy({
        by: ["isAnomaly"],
        where,
        _count: {
          _all: true,
        },
      }),

      prisma.detectionResult.findMany({
        where,
        take: 5,
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          targetId: true,
          targetName: true,
          targetAddress: true,
          targetProbeType: true,
          incidentId: true,
          modelName: true,
          modelVersion: true,
          isAnomaly: true,
          anomalyScore: true,
          windowStart: true,
          windowEnd: true,
          createdAt: true,
        },
      }),
    ]);

    const anomalies =
      anomalyGroups.find((item) => item.isAnomaly)?._count._all ?? 0;

    const normal =
      anomalyGroups.find((item) => !item.isAnomaly)?._count._all ?? 0;

    return {
      total,
      anomalies,
      normal,
      recent,
    };
  },

  async findTargetsForStatus() {
    return prisma.monitoringTarget.findMany({
      select: {
        id: true,
        isActive: true,
      },
    });
  },
};
