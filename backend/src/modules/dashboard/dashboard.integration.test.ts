import express, { type RequestHandler } from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

import { prisma } from "../../config/prisma.js";

import type { PrometheusClient } from "../../infrastructure/prometheus/prometheus.client.js";
import type { PrometheusVectorSample } from "../../infrastructure/prometheus/prometheus.type.js";

import { PrometheusClientError } from "../../infrastructure/prometheus/prometheus.error.js";

import { createDashboardRoutes } from "./dashboard.routes.js";

// Menyimpan sample Prometheus yang digunakan dalam pengujian.
let probeSamples: PrometheusVectorSample[] = [];
let exporterSamples: PrometheusVectorSample[] = [];

// Membuat sample vector dengan label target_id.
function createVectorSample(
  targetId: string,
  value: "0" | "1",
): PrometheusVectorSample {
  return {
    metric: {
      target_id: targetId,
    },
    value: [Date.now() / 1000, value],
  } as PrometheusVectorSample;
}

// Mock PrometheusClient.
// Query tetap dibedakan berdasarkan expression yang dikirim Service.
const mockPrometheusClient = {
  query: vi.fn(async (expression: string) => ({
    data: {
      resultType: "vector" as const,
      result: expression.startsWith("probe_success")
        ? probeSamples
        : exporterSamples,
    },
  })),
} as unknown as Pick<PrometheusClient, "query">;

// Membuat Express app khusus untuk integration test.
const app = express();

app.use(express.json());

app.use(
  "/api/dashboard",
  createDashboardRoutes({
    prometheusClient: mockPrometheusClient,

    // Autentikasi dilewati pada test ini.
    // Middleware authenticate tetap digunakan secara default pada production.
    authenticateMiddleware: ((_req, _res, next) => {
      next();
    }) as RequestHandler,
  }),
);

describe("Dashboard API Integration Tests", () => {
  afterAll(async () => {
    // Bersihkan mock setelah pengujian.
    vi.restoreAllMocks();

    // Tutup koneksi Prisma jika proses test sudah selesai.
    await prisma.$disconnect();
  });

  describe("GET /api/dashboard/summary", () => {
    it("should return aggregated dashboard summary", async () => {
      const suffix = randomUUID();

      let userId: string | null = null;
      const targetIds: string[] = [];
      const incidentIds: string[] = [];
      const detectionIds: string[] = [];

      try {
        // Ambil baseline sebelum membuat data pengujian.
        const baselineResponse = await request(app).get(
          "/api/dashboard/summary",
        );

        expect(baselineResponse.status).toBe(200);

        const baseline = baselineResponse.body.data;

        // Buat user sebagai pemilik monitoring target.
        const user = await prisma.user.create({
          data: {
            username: `dashboard-${suffix}`,
            passwordHash: "integration-test-hash",
          },
        });

        userId = user.id;

        // Helper untuk membuat monitoring target.
        const createTarget = (name: string, isActive: boolean) => {
          return prisma.monitoringTarget.create({
            data: {
              name,
              address: `https://${name}.example.test`,
              probeType: "HTTPS",
              intervalSeconds: 15,
              timeoutSeconds: 5,
              isActive,
              createdBy: user.id,
            },
          });
        };

        // Buat lima target dengan kondisi berbeda.
        const [
          upTarget,
          downTarget,
          noDataTarget,
          exporterErrorTarget,
          inactiveTarget,
        ] = await Promise.all([
          createTarget(`up-${suffix}`, true),
          createTarget(`down-${suffix}`, true),
          createTarget(`no-data-${suffix}`, true),
          createTarget(`exporter-error-${suffix}`, true),
          createTarget(`inactive-${suffix}`, false),
        ]);

        const targets = [
          upTarget,
          downTarget,
          noDataTarget,
          exporterErrorTarget,
          inactiveTarget,
        ];

        targetIds.push(...targets.map((target) => target.id));

        // Target pertama mempunyai probe_success = 1.
        // Target kedua mempunyai probe_success = 0.
        // Target ketiga tidak mempunyai sample probe_success.
        // Target keempat mempunyai exporter up = 0.
        probeSamples = [
          createVectorSample(upTarget.id, "1"),
          createVectorSample(downTarget.id, "0"),
          createVectorSample(exporterErrorTarget.id, "0"),
        ];

        exporterSamples = [
          createVectorSample(upTarget.id, "1"),
          createVectorSample(downTarget.id, "1"),
          createVectorSample(noDataTarget.id, "1"),
          createVectorSample(exporterErrorTarget.id, "0"),
        ];

        // Buat dua incident dengan status dan severity berbeda.
        const now = new Date();

        const openIncident = await prisma.incident.create({
          data: {
            targetId: downTarget.id,
            targetName: downTarget.name,
            targetAddress: downTarget.address,
            targetProbeType: downTarget.probeType,
            title: "Dashboard integration test - Open",
            incidentType: "TARGET_UNAVAILABLE",
            severity: "HIGH",
            status: "OPEN",
            fingerprint: `dashboard-open-${suffix}`,
            firstSeenAt: now,
            lastSeenAt: now,
            detectionCount: 1,
          },
        });

        const resolvedIncident = await prisma.incident.create({
          data: {
            targetId: upTarget.id,
            targetName: upTarget.name,
            targetAddress: upTarget.address,
            targetProbeType: upTarget.probeType,
            title: "Dashboard integration test - Resolved",
            incidentType: "LATENCY",
            severity: "LOW",
            status: "RESOLVED",
            fingerprint: `dashboard-resolved-${suffix}`,
            firstSeenAt: now,
            lastSeenAt: now,
            resolvedAt: now,
            detectionCount: 1,
          },
        });

        incidentIds.push(openIncident.id, resolvedIncident.id);

        // Buat satu anomaly detection dan satu normal detection.
        const windowStart = new Date(now.getTime() - 60_000);

        const anomalyDetection = await prisma.detectionResult.create({
          data: {
            targetId: downTarget.id,
            incidentId: openIncident.id,
            targetName: downTarget.name,
            targetAddress: downTarget.address,
            targetProbeType: downTarget.probeType,
            modelName: "dashboard-test-model",
            modelVersion: "1.0.0",
            isAnomaly: true,
            anomalyScore: 0.95,
            features: {
              latencyMs: 5000,
            },
            windowStart,
            windowEnd: now,
          },
        });

        const normalDetection = await prisma.detectionResult.create({
          data: {
            targetId: upTarget.id,
            targetName: upTarget.name,
            targetAddress: upTarget.address,
            targetProbeType: upTarget.probeType,
            modelName: "dashboard-test-model",
            modelVersion: "1.0.0",
            isAnomaly: false,
            anomalyScore: 0.05,
            features: {
              latencyMs: 120,
            },
            windowStart,
            windowEnd: now,
          },
        });

        detectionIds.push(anomalyDetection.id, normalDetection.id);

        // Panggil endpoint setelah fixture selesai dibuat.
        const response = await request(app).get("/api/dashboard/summary");

        expect(response.status).toBe(200);

        expect(response.body).toMatchObject({
          success: true,
          message: "Dashboard summary retrieved successfully",
        });

        const { data } = response.body;

        // Verifikasi ringkasan monitoring target.
        expect(data.targets).toMatchObject({
          total: baseline.targets.total + 5,
          active: baseline.targets.active + 4,
          inactive: baseline.targets.inactive + 1,
          up: baseline.targets.up + 1,
          down: baseline.targets.down + 1,
          unknown: baseline.targets.unknown + 2,
          prometheusAvailable: true,
        });

        // Verifikasi ringkasan incident.
        expect(data.incidents.total).toBe(baseline.incidents.total + 2);

        expect(data.incidents.byStatus.OPEN).toBe(
          baseline.incidents.byStatus.OPEN + 1,
        );

        expect(data.incidents.byStatus.RESOLVED).toBe(
          baseline.incidents.byStatus.RESOLVED + 1,
        );

        expect(data.incidents.bySeverity.HIGH).toBe(
          baseline.incidents.bySeverity.HIGH + 1,
        );

        expect(data.incidents.bySeverity.LOW).toBe(
          baseline.incidents.bySeverity.LOW + 1,
        );

        expect(
          data.incidents.recent.some(
            (item: { id: string }) => item.id === openIncident.id,
          ),
        ).toBe(true);

        // Verifikasi ringkasan detection dalam 24 jam terakhir.
        expect(data.detections.total).toBe(baseline.detections.total + 2);

        expect(data.detections.anomalies).toBe(
          baseline.detections.anomalies + 1,
        );

        expect(data.detections.normal).toBe(baseline.detections.normal + 1);

        expect(
          data.detections.recent.some(
            (item: { id: string }) => item.id === anomalyDetection.id,
          ),
        ).toBe(true);

        // Pastikan hanya dua instant query yang digunakan per request.
        expect(mockPrometheusClient.query).toHaveBeenCalledWith(
          'probe_success{target_id!=""}',
        );

        expect(mockPrometheusClient.query).toHaveBeenCalledWith(
          'up{target_id!=""}',
        );
      } finally {
        // Bersihkan fixture walaupun assertion mengalami kegagalan.
        if (detectionIds.length > 0) {
          await prisma.detectionResult.deleteMany({
            where: {
              id: {
                in: detectionIds,
              },
            },
          });
        }

        if (incidentIds.length > 0) {
          await prisma.incident.deleteMany({
            where: {
              id: {
                in: incidentIds,
              },
            },
          });
        }

        if (targetIds.length > 0) {
          await prisma.monitoringTarget.deleteMany({
            where: {
              id: {
                in: targetIds,
              },
            },
          });
        }

        if (userId) {
          await prisma.user.delete({
            where: {
              id: userId,
            },
          });
        }

        // Kembalikan sample ke kondisi kosong.
        probeSamples = [];
        exporterSamples = [];
      }
    });

    it("should return unknown status when Prometheus is unavailable", async () => {
      const suffix = randomUUID();

      // Buat user untuk kepemilikan target pengujian.
      const user = await prisma.user.create({
        data: {
          username: `dashboard-unavailable-${suffix}`,
          passwordHash: "integration-test-hash",
        },
      });

      // Buat setidaknya satu target aktif agar Service memanggil Prometheus.
      const target = await prisma.monitoringTarget.create({
        data: {
          name: `unavailable-${suffix}`,
          address: `https://unavailable-${suffix}.example.test`,
          probeType: "HTTPS",
          intervalSeconds: 15,
          timeoutSeconds: 5,
          isActive: true,
          createdBy: user.id,
        },
      });

      try {
        // Pastikan kedua query Prometheus mendapatkan response yang berbeda.
        probeSamples = [];
        exporterSamples = [];

        // Buat query pertama gagal dengan error Prometheus.
        vi.mocked(mockPrometheusClient.query).mockRejectedValueOnce(
          new PrometheusClientError("Prometheus unavailable"),
        );

        const response = await request(app).get("/api/dashboard/summary");

        expect(response.status).toBe(200);

        const { targets } = response.body.data;

        // Ketika Prometheus gagal, seluruh target aktif dianggap UNKNOWN.
        expect(targets.prometheusAvailable).toBe(false);
        expect(targets.up).toBe(0);
        expect(targets.down).toBe(0);
        expect(targets.unknown).toBe(targets.active);

        // Pastikan target fixture memang masuk dalam agregasi.
        expect(targets.active).toBeGreaterThan(0);
      } finally {
        // Bersihkan fixture setelah test selesai.
        await prisma.monitoringTarget.delete({
          where: { id: target.id },
        });

        await prisma.user.delete({
          where: { id: user.id },
        });

        probeSamples = [];
        exporterSamples = [];
      }
    });
  });
});
