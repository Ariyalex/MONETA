import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";
import { AiDetectionBatch } from "./ai-internal.schema.js";

// ============================================================
// Test Configuration
// ============================================================

const AI_SERVICE_TOKEN = process.env.AI_SERVICE_TOKEN;

// Identitas unik untuk seluruh data yang dibuat oleh test.
const testRunId = randomUUID().replaceAll("-", "");

const testUsername = `ai-integration-${testRunId}`;

const MISSING_TARGET_ID = "00000000-0000-4000-8000-000000000000";

// ============================================================
// Test Fixtures
// ============================================================

let testUserId: string | undefined;

let activeTargetId: string;
let inactiveTargetId: string;

const createdTargetIds: string[] = [];

// ============================================================
// Helpers
// ============================================================

// Membuat helper request dengan autentikasi AI Service.
function aiRequest() {
  if (!AI_SERVICE_TOKEN) {
    throw new Error("AI_SERVICE_TOKEN is not configured");
  }

  const authorization = `Bearer ${AI_SERVICE_TOKEN}`;

  return {
    // Membuat authenticated GET request.
    get(path: string) {
      return request(app).get(path).set("Authorization", authorization);
    },

    // Membuat authenticated POST request.
    post(path: string) {
      return request(app).post(path).set("Authorization", authorization);
    },
  };
}

// Membuat monitoring target langsung di database test.
// Fokus pengujian ini adalah internal AI API, bukan target CRUD.
async function createTestTarget(options: {
  name: string;
  address: string;
  isActive: boolean;
}): Promise<string> {
  if (!testUserId) {
    throw new Error("Test user has not been initialized");
  }

  const target = await prisma.monitoringTarget.create({
    data: {
      name: options.name,
      address: options.address,
      description: "Temporary target for AI integration testing",
      probeType: "HTTPS",
      intervalSeconds: 15,
      timeoutSeconds: 5,
      isActive: options.isActive,
      createdBy: testUserId,
    },
    select: {
      id: true,
    },
  });

  createdTargetIds.push(target.id);

  return target.id;
}

// Membuat payload inference dengan rentang waktu valid.
function createDetectionBatch(
  targetId: string,
  options: {
    isAnomaly: boolean;
    severity?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    anomalyScore?: number;
    incidentType?: string;
    runId?: string;
  },
): AiDetectionBatch {
  const evaluatedAt = new Date();

  const windowStart = new Date(evaluatedAt.getTime() - 15 * 60 * 1000);

  return {
    runId: options.runId ?? randomUUID(),
    modelName: "moneta-anomaly-detector",
    modelVersion: "1.0.0",
    evaluatedAt: evaluatedAt.toISOString(),

    window: {
      start: windowStart.toISOString(),
      end: evaluatedAt.toISOString(),
    },

    results: [
      {
        targetId,
        isAnomaly: options.isAnomaly,

        // Normal detection tetap dapat memiliki anomaly score.
        anomalyScore: options.anomalyScore ?? (options.isAnomaly ? 0.95 : 0.05),

        features: {
          latencyMean: 850.5,
          latencyMax: 1800.0,
          failureRate: 0.35,
        },

        reasonCodes: options.isAnomaly
          ? ["HIGH_LATENCY", "ELEVATED_FAILURE_RATE"]
          : [],

        // Informasi incident hanya dikirim ketika terdeteksi anomali.
        ...(options.isAnomaly
          ? {
              severity: options.severity ?? "HIGH",
              incidentType: options.incidentType ?? "TEST_HIGH_LATENCY",
              title: "Integration test anomaly",
              description: "Anomaly generated during integration testing.",
            }
          : {}),
      },
    ],
  };
}

// Membentuk fingerprint yang sama dengan implementasi service.
function createFingerprint(targetId: string, incidentType: string): string {
  const normalizedType = incidentType.trim().toUpperCase().replace(/\s+/g, "_");

  return `ai:${targetId}:${normalizedType}`;
}

// ============================================================
// Test Lifecycle
// ============================================================

beforeAll(async () => {
  if (!AI_SERVICE_TOKEN) {
    throw new Error(
      "AI_SERVICE_TOKEN must be configured before running integration tests",
    );
  }

  // Membuat user untuk relasi createdBy pada monitoring target.
  const user = await prisma.user.create({
    data: {
      username: testUsername,
      passwordHash: "integration-test-not-a-real-password",
    },
    select: {
      id: true,
    },
  });

  testUserId = user.id;

  // Target aktif harus muncul pada GET monitoring-targets.
  activeTargetId = await createTestTarget({
    name: `AI Integration Active ${testRunId}`,
    address: `https://active-${testRunId}.example.com/`,
    isActive: true,
  });

  // Target tidak aktif tidak boleh muncul pada GET monitoring-targets
  // dan tidak boleh menerima hasil inference.
  inactiveTargetId = await createTestTarget({
    name: `AI Integration Inactive ${testRunId}`,
    address: `https://inactive-${testRunId}.example.com/`,
    isActive: false,
  });
}, 30_000);

afterAll(async () => {
  // Bersihkan data yang dibuat oleh test.
  if (createdTargetIds.length > 0) {
    const incidents = await prisma.incident.findMany({
      where: {
        targetId: {
          in: createdTargetIds,
        },
      },
      select: {
        id: true,
      },
    });

    const incidentIds = incidents.map((incident) => incident.id);

    // Hapus event sebelum incident.
    if (incidentIds.length > 0) {
      await prisma.incidentEvent.deleteMany({
        where: {
          incidentId: {
            in: incidentIds,
          },
        },
      });
    }

    // Hapus seluruh detection result dari target test.
    await prisma.detectionResult.deleteMany({
      where: {
        targetId: {
          in: createdTargetIds,
        },
      },
    });

    // Hapus incident yang dibuat selama pengujian.
    if (incidentIds.length > 0) {
      await prisma.incident.deleteMany({
        where: {
          id: {
            in: incidentIds,
          },
        },
      });
    }

    // Hapus monitoring target.
    await prisma.monitoringTarget.deleteMany({
      where: {
        id: {
          in: createdTargetIds,
        },
      },
    });
  }

  // Hapus user test setelah seluruh target dihapus.
  if (testUserId) {
    await prisma.user.delete({
      where: {
        id: testUserId,
      },
    });
  }

  // Tidak memanggil prisma.$disconnect() karena Prisma singleton
  // dapat digunakan oleh test suite lain.
}, 30_000);

// ============================================================
// Internal AI API Integration Tests
// ============================================================

describe("Internal AI API Integration Tests", () => {
  // ==========================================================
  // Authentication
  // ==========================================================

  it("should reject requests without a Bearer Token", async () => {
    const response = await request(app).get(
      "/api/internal/ai/monitoring-targets",
    );

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("should reject requests with an invalid Bearer Token", async () => {
    const response = await request(app)
      .get("/api/internal/ai/monitoring-targets")
      .set("Authorization", "Bearer invalid-token");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  // ==========================================================
  // GET /api/internal/ai/monitoring-targets
  // ==========================================================

  describe("GET /api/internal/ai/monitoring-targets", () => {
    it("should return only active monitoring targets", async () => {
      const response = await aiRequest().get(
        "/api/internal/ai/monitoring-targets",
      );

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.message).toBe(
        "Monitoring targets retrieved successfully",
      );

      expect(Array.isArray(response.body.data)).toBe(true);

      const activeTarget = response.body.data.find(
        (target: { id: string }) => target.id === activeTargetId,
      );

      const inactiveTarget = response.body.data.find(
        (target: { id: string }) => target.id === inactiveTargetId,
      );

      // Target aktif harus disertakan.
      expect(activeTarget).toBeDefined();

      expect(activeTarget).toMatchObject({
        id: activeTargetId,
        probeType: "HTTPS",
        intervalSeconds: 15,
        timeoutSeconds: 5,
      });

      // Target tidak aktif tidak boleh disertakan.
      expect(inactiveTarget).toBeUndefined();

      // API tidak boleh mengekspos informasi internal user.
      expect(activeTarget).not.toHaveProperty("createdBy");
      expect(activeTarget).not.toHaveProperty("passwordHash");
    });

    it("should return an empty array when no active targets exist in the matching dataset", async () => {
      // Test ini memeriksa bahwa target tidak aktif tidak dikembalikan.
      const response = await aiRequest().get(
        "/api/internal/ai/monitoring-targets",
      );

      expect(response.status).toBe(200);

      expect(
        response.body.data.some(
          (target: { id: string }) => target.id === inactiveTargetId,
        ),
      ).toBe(false);
    });
  });

  // ==========================================================
  // POST /api/internal/ai/detection-results
  // ==========================================================

  describe("POST /api/internal/ai/detection-results", () => {
    // --------------------------------------------------------
    // Authentication and Validation
    // --------------------------------------------------------

    it("should reject detection ingestion without authentication", async () => {
      const batch = createDetectionBatch(activeTargetId, {
        isAnomaly: false,
      });

      const response = await request(app)
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it("should reject an invalid inference payload", async () => {
      // Anomaly tidak memiliki severity dan incidentType.
      const payload = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
      });

      const invalidPayload = {
        ...payload,
        results: [
          {
            targetId: activeTargetId,
            isAnomaly: true,
            anomalyScore: 0.95,
            features: {},
            reasonCodes: [],
          },
        ],
      };

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(invalidPayload);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe("Invalid detection result payload");

      expect(response.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: expect.stringContaining("severity"),
          }),
          expect.objectContaining({
            path: expect.stringContaining("incidentType"),
          }),
        ]),
      );
    });

    // --------------------------------------------------------
    // Normal Detection
    // --------------------------------------------------------

    it("should save a normal detection without creating an incident", async () => {
      const batch = createDetectionBatch(activeTargetId, {
        isAnomaly: false,
      });

      const incidentCountBefore = await prisma.incident.count({
        where: {
          targetId: activeTargetId,
        },
      });

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.message).toBe(
        "AI detection results processed successfully",
      );

      expect(response.body.data.summary).toMatchObject({
        received: 1,
        createdDetections: 1,
        duplicateDetections: 0,
        createdIncidents: 0,
        updatedIncidents: 0,
        reopenedIncidents: 0,
      });

      const detection = await prisma.detectionResult.findFirst({
        where: {
          runId: batch.runId,
          targetId: activeTargetId,
        },
      });

      expect(detection).not.toBeNull();

      expect(detection).toMatchObject({
        targetId: activeTargetId,
        incidentId: null,
        runId: batch.runId,
        modelName: batch.modelName,
        modelVersion: batch.modelVersion,
        isAnomaly: false,
      });

      // Snapshot target harus tersimpan.
      expect(detection?.targetName).toBeTruthy();
      expect(detection?.targetAddress).toBeTruthy();
      expect(detection?.targetProbeType).toBe("HTTPS");

      // Detection normal tidak boleh membuat incident.
      // Pastikan detection normal tidak terhubung dengan incident.
      expect(detection?.incidentId).toBeNull();

      // Hitung kembali incident setelah ingestion.
      const incidentCountAfter = await prisma.incident.count({
        where: {
          targetId: activeTargetId,
        },
      });

      // Detection normal tidak boleh membuat incident baru.
      expect(incidentCountAfter).toBe(incidentCountBefore);

      expect(detection?.incidentId).toBeNull();
    });

    // --------------------------------------------------------
    // Anomaly Detection
    // --------------------------------------------------------

    it("should create a detection result and incident when an anomaly is detected", async () => {
      const incidentType = `TEST_NEW_ANOMALY_${testRunId}`;

      const batch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
        anomalyScore: 0.94,
      });

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.data.summary).toMatchObject({
        received: 1,
        createdDetections: 1,
        duplicateDetections: 0,
        createdIncidents: 1,
        updatedIncidents: 0,
        reopenedIncidents: 0,
      });

      const fingerprint = createFingerprint(activeTargetId, incidentType);

      const incident = await prisma.incident.findUnique({
        where: {
          fingerprint,
        },
        include: {
          detectionResults: true,
          incidentEvents: true,
        },
      });

      expect(incident).not.toBeNull();

      expect(incident).toMatchObject({
        targetId: activeTargetId,
        targetName: expect.any(String),
        targetAddress: expect.any(String),
        targetProbeType: "HTTPS",
        severity: "HIGH",
        status: "OPEN",
        detectionCount: 1,
      });

      expect(incident?.detectionResults).toHaveLength(1);

      expect(incident?.incidentEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventType: "STATUS_CHANGED",
            oldStatus: null,
            newStatus: "OPEN",
          }),
        ]),
      );

      const detection = incident?.detectionResults[0];

      expect(detection).toBeDefined();
      expect(detection?.isAnomaly).toBe(true);
      expect(detection?.incidentId).toBe(incident?.id);
      expect(detection?.anomalyScore).toBe(0.94);
    });

    // --------------------------------------------------------
    // Repeated Anomaly and Severity Escalation
    // --------------------------------------------------------

    it("should update an existing incident instead of creating a duplicate", async () => {
      const incidentType = `TEST_ESCALATION_${testRunId}`;

      // Inference pertama menghasilkan incident MEDIUM.
      const firstBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "MEDIUM",
        incidentType,
        anomalyScore: 0.65,
      });

      const firstResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(firstBatch);

      expect(firstResponse.status).toBe(200);

      const fingerprint = createFingerprint(activeTargetId, incidentType);

      const firstIncident = await prisma.incident.findUnique({
        where: {
          fingerprint,
        },
      });

      expect(firstIncident).not.toBeNull();

      // Inference kedua menghasilkan severity HIGH.
      const secondBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
        anomalyScore: 0.91,
      });

      const secondResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(secondBatch);

      expect(secondResponse.status).toBe(200);

      expect(secondResponse.body.data.summary).toMatchObject({
        received: 1,
        createdDetections: 1,
        duplicateDetections: 0,
        createdIncidents: 0,
        updatedIncidents: 1,
        reopenedIncidents: 0,
      });

      const updatedIncident = await prisma.incident.findUnique({
        where: {
          fingerprint,
        },
      });

      expect(updatedIncident?.id).toBe(firstIncident?.id);
      expect(updatedIncident?.severity).toBe("HIGH");
      expect(updatedIncident?.status).toBe("OPEN");
      expect(updatedIncident?.detectionCount).toBe(2);

      // Pastikan tidak ada incident duplikat dengan fingerprint sama.
      const incidentCount = await prisma.incident.count({
        where: {
          fingerprint,
        },
      });

      expect(incidentCount).toBe(1);

      // Pastikan eskalasi severity tercatat.
      const severityEvent = await prisma.incidentEvent.findFirst({
        where: {
          incidentId: firstIncident!.id,
          eventType: "SEVERITY_CHANGED",
        },
      });

      expect(severityEvent).toMatchObject({
        oldSeverity: "MEDIUM",
        newSeverity: "HIGH",
      });
    });

    // --------------------------------------------------------
    // Idempotency
    // --------------------------------------------------------

    it("should not create duplicate detections when the same run is submitted twice", async () => {
      const incidentType = `TEST_IDEMPOTENCY_${testRunId}`;

      const batch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
        anomalyScore: 0.92,
      });

      // Pengiriman pertama harus membuat detection dan incident.
      const firstResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(firstResponse.status).toBe(200);

      expect(firstResponse.body.data.summary.createdDetections).toBe(1);
      expect(firstResponse.body.data.summary.createdIncidents).toBe(1);

      // Payload identik dikirim kembali dengan runId sama.
      const secondResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(secondResponse.status).toBe(200);

      expect(secondResponse.body.data.summary).toMatchObject({
        received: 1,
        createdDetections: 0,
        duplicateDetections: 1,
        createdIncidents: 0,
        updatedIncidents: 0,
        reopenedIncidents: 0,
      });

      // Tidak boleh ada dua DetectionResult untuk run yang sama.
      const detectionCount = await prisma.detectionResult.count({
        where: {
          runId: batch.runId,
          targetId: activeTargetId,
        },
      });

      expect(detectionCount).toBe(1);

      const incident = await prisma.incident.findUnique({
        where: {
          fingerprint: createFingerprint(activeTargetId, incidentType),
        },
      });

      expect(incident?.detectionCount).toBe(1);
    });

    // --------------------------------------------------------
    // Reopen Resolved Incident
    // --------------------------------------------------------

    it("should reopen a resolved incident when a new anomaly is detected", async () => {
      const incidentType = `TEST_REOPEN_${testRunId}`;

      // Buat incident pertama.
      const firstBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
      });

      const firstResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(firstBatch);

      expect(firstResponse.status).toBe(200);

      const fingerprint = createFingerprint(activeTargetId, incidentType);

      const incident = await prisma.incident.findUniqueOrThrow({
        where: {
          fingerprint,
        },
      });

      // Simulasikan incident yang sebelumnya sudah diselesaikan.
      await prisma.incident.update({
        where: {
          id: incident.id,
        },
        data: {
          status: "RESOLVED",
          resolvedAt: new Date(),
        },
      });

      // Kirim anomali baru untuk incident type yang sama.
      const secondBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
      });

      const secondResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(secondBatch);

      expect(secondResponse.status).toBe(200);

      expect(secondResponse.body.data.summary.reopenedIncidents).toBe(1);

      const reopenedIncident = await prisma.incident.findUnique({
        where: {
          id: incident.id,
        },
      });

      expect(reopenedIncident).toMatchObject({
        status: "OPEN",
        resolvedAt: null,
        detectionCount: 2,
      });

      // Pastikan perubahan status tercatat dalam event history.
      const reopenEvent = await prisma.incidentEvent.findFirst({
        where: {
          incidentId: incident.id,
          eventType: "STATUS_CHANGED",
          oldStatus: "RESOLVED",
          newStatus: "OPEN",
        },
      });

      expect(reopenEvent).not.toBeNull();
    });

    // --------------------------------------------------------
    // Ignored Incident
    // --------------------------------------------------------

    it("should not reopen an ignored incident automatically", async () => {
      const incidentType = `TEST_IGNORED_${testRunId}`;

      const firstBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
      });

      const firstResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(firstBatch);

      expect(firstResponse.status).toBe(200);

      const incident = await prisma.incident.findUniqueOrThrow({
        where: {
          fingerprint: createFingerprint(activeTargetId, incidentType),
        },
      });

      // Simulasikan incident yang diabaikan oleh pengguna.
      await prisma.incident.update({
        where: {
          id: incident.id,
        },
        data: {
          status: "IGNORED",
        },
      });

      const secondBatch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
      });

      const secondResponse = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(secondBatch);

      expect(secondResponse.status).toBe(200);

      const updatedIncident = await prisma.incident.findUnique({
        where: {
          id: incident.id,
        },
      });

      // Sesuai kebijakan service, IGNORED tidak otomatis dibuka kembali.
      expect(updatedIncident?.status).toBe("IGNORED");
      expect(updatedIncident?.detectionCount).toBe(2);
    });

    // --------------------------------------------------------
    // Missing Target
    // --------------------------------------------------------

    it("should reject detection for a nonexistent target", async () => {
      const batch = createDetectionBatch(MISSING_TARGET_ID, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType: `TEST_MISSING_${testRunId}`,
      });

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);

      expect(response.body.message).toContain("Monitoring target not found");
    });

    // --------------------------------------------------------
    // Inactive Target
    // --------------------------------------------------------

    it("should reject detection for an inactive target", async () => {
      const batch = createDetectionBatch(inactiveTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType: `TEST_INACTIVE_${testRunId}`,
      });

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);

      expect(response.body.message).toContain("Monitoring target is inactive");

      // Target tidak boleh menghasilkan DetectionResult.
      const detectionCount = await prisma.detectionResult.count({
        where: {
          runId: batch.runId,
          targetId: inactiveTargetId,
        },
      });

      expect(detectionCount).toBe(0);
    });

    // --------------------------------------------------------
    // Transaction Rollback
    // --------------------------------------------------------

    it("should rollback the entire batch when one target is invalid", async () => {
      const incidentType = `TEST_ROLLBACK_${testRunId}`;

      const batch = createDetectionBatch(activeTargetId, {
        isAnomaly: true,
        severity: "HIGH",
        incidentType,
      });

      // Tambahkan target kedua yang tidak ditemukan.
      // Hasil pertama seharusnya di-rollback ketika hasil kedua gagal.
      batch.results.push({
        targetId: MISSING_TARGET_ID,
        isAnomaly: false,
        anomalyScore: 0.05,
        features: {},
        reasonCodes: [],
      });

      const response = await aiRequest()
        .post("/api/internal/ai/detection-results")
        .send(batch);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);

      // Hasil pertama tidak boleh tertinggal di database.
      const detections = await prisma.detectionResult.findMany({
        where: {
          runId: batch.runId,
        },
      });

      expect(detections).toHaveLength(0);

      // Incident yang sempat dibuat dalam transaksi juga harus rollback.
      const incident = await prisma.incident.findUnique({
        where: {
          fingerprint: createFingerprint(activeTargetId, incidentType),
        },
      });

      expect(incident).toBeNull();
    });
  });
});
