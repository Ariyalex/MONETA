import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../shared/errors/app-error.js";
import { AiDetectionBatch } from "./ai-internal.schema.js";

const SERVERITY_RANK = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
} as const;

type Severity = keyof typeof SERVERITY_RANK;

export class AiInternalService {
  async getActiveTargets() {
    return prisma.monitoringTarget.findMany({
      where: {
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        address: true,
        probeType: true,
        intervalSeconds: true,
        timeoutSeconds: true,
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  }

  private isSeverityEscalated(current: Severity, incoming: Severity): boolean {
    return SERVERITY_RANK[incoming] > SERVERITY_RANK[current];
  }

  private createFingerprint(targetId: string, incidentType: string): string {
    const normalizedType = incidentType
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "_");

    return `ai:${targetId}:${normalizedType}`;
  }

  //   menerima dan menyimpan satu batch hasil inference
  async ingestDetectionBatch(batch: AiDetectionBatch) {
    const evaluatedAt = new Date(batch.evaluatedAt);
    const windowStart = new Date(batch.window.start);
    const windowEnd = new Date(batch.window.end);

    return prisma.$transaction(async (tx) => {
      let createdDetections = 0;
      let duplicateDetections = 0;
      let createdIncidents = 0;
      let updatedIncidents = 0;
      let reopenedIncidents = 0;

      const processedResults: Array<{
        targetId: string;
        detectionResultId: string;
        incidentId: string | null;
        isDuplicate: boolean;
      }> = [];

      for (const result of batch.results) {
        // satu target dan satu run hanya boleh menghasilkan satu detection
        const idempotencyKey = `${batch.runId}:${result.targetId}`;

        const existingDetection = await tx.detectionResult.findUnique({
          where: {
            idempotencyKey,
          },
          select: {
            id: true,
            incidentId: true,
          },
        });
        if (existingDetection) {
          duplicateDetections++;

          processedResults.push({
            targetId: result.targetId,
            detectionResultId: existingDetection.id,
            incidentId: existingDetection.incidentId,
            isDuplicate: true,
          });

          continue;
        }

        // pengecekan target harus masih ada di database
        const target = await tx.monitoringTarget.findUnique({
          where: {
            id: result.targetId,
          },
        });

        if (!target) {
          throw new AppError(
            404,
            `Monitoring target not found: ${result.targetId}`,
          );
        }

        if (!target.isActive) {
          throw new AppError(
            409,
            `Monitoring target is inactive: ${result.targetId}`,
          );
        }

        let incidentId: string | null = null;

        if (result.isAnomaly) {
          const severity = result.severity! as Severity;
          const incidentType = result.incidentType!;

          const fingerprint = this.createFingerprint(target.id, incidentType);

          const existingIncident = await tx.incident.findUnique({
            where: {
              fingerprint,
            },
          });

          if (!existingIncident) {
            // buat new incident
            const incident = await tx.incident.create({
              data: {
                targetId: target.id,
                targetName: target.name,
                targetAddress: target.address,
                targetProbeType: target.probeType,

                title:
                  result.title ??
                  `Anomaly detected: ${target.name}`.slice(0, 100),
                description:
                  result.description ??
                  `Anomaly detected by ${batch.modelName}. Reason codes: ${result.reasonCodes.join(", ")}`,
                incidentType,
                severity,
                status: "OPEN",
                fingerprint,
                firstSeenAt: evaluatedAt,
                lastSeenAt: evaluatedAt,
                detectionCount: 1,
              },
            });

            incidentId = incident.id;
            createdIncidents++;

            await tx.incidentEvent.create({
              data: {
                incidentId: incident.id,
                eventType: "STATUS_CHANGED",
                oldStatus: null,
                newStatus: "OPEN",
                note: "Incident automatically created from AI anomaly detection",
              },
            });
          } else {
            // update existing incident
            incidentId = existingIncident.id;
            const isReopening = existingIncident.status === "RESOLVED";

            const isEscalated = this.isSeverityEscalated(
              existingIncident.severity,
              severity,
            );

            const nextStatus = isReopening ? "OPEN" : existingIncident.status;

            const firstSeenAt =
              evaluatedAt < existingIncident.firstSeenAt
                ? evaluatedAt
                : existingIncident.firstSeenAt;

            const lastSeenAt =
              !existingIncident.lastSeenAt ||
              evaluatedAt > existingIncident.lastSeenAt
                ? evaluatedAt
                : existingIncident.lastSeenAt;

            const updateData: Prisma.IncidentUpdateInput = {
              firstSeenAt,
              lastSeenAt,
              detectionCount: {
                increment: 1,
              },
            };

            if (isReopening) {
              updateData.status = "OPEN";
              updateData.resolvedAt = null;
            }

            if (isEscalated) {
              updateData.severity = severity;
            }

            await tx.incident.update({
              where: {
                id: existingIncident.id,
              },
              data: updateData,
            });

            updatedIncidents++;

            if (isReopening) {
              await tx.incidentEvent.create({
                data: {
                  incidentId: existingIncident.id,
                  eventType: "STATUS_CHANGED",
                  oldStatus: existingIncident.status,
                  newStatus: nextStatus,
                  note: "Incident reopened because a new anomaly was detected",
                },
              });

              reopenedIncidents++;
            }

            if (isEscalated) {
              await tx.incidentEvent.create({
                data: {
                  incidentId: existingIncident.id,
                  eventType: "SEVERITY_CHANGED",
                  oldSeverity: existingIncident.severity,
                  newSeverity: severity,
                  note: "Incident severity escalated by AI detection",
                },
              });
            }
          }
        }

        // persist detection results

        // simpan features dan reason codes dalam satu JSON object
        const features = {
          ...result.features,
          reasonCodes: result.reasonCodes,
        } as Prisma.InputJsonObject;

        const detection = await tx.detectionResult.create({
          data: {
            targetId: target.id,
            incidentId,
            runId: batch.runId,
            idempotencyKey,
            targetName: target.name,
            targetAddress: target.address,
            targetProbeType: target.probeType,
            modelName: batch.modelName,
            modelVersion: batch.modelVersion,
            isAnomaly: result.isAnomaly,
            anomalyScore: result.anomalyScore ?? null,
            features,
            windowStart,
            windowEnd,
          },
        });

        createdDetections++;

        processedResults.push({
          targetId: target.id,
          detectionResultId: detection.id,
          incidentId,
          isDuplicate: false,
        });
      }

      return {
        runId: batch.runId,
        evaluatedAt: batch.evaluatedAt,
        summary: {
          received: batch.results.length,
          createdDetections,
          duplicateDetections,
          createdIncidents,
          updatedIncidents,
          reopenedIncidents,
        },
        results: processedResults,
      };
    });
  }
}
