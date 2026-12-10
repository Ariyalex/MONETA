import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";

// ============================================================
// Test Configuration
// ============================================================

const testRunId = randomUUID().replaceAll("-", "");

const username = process.env.SEED_ADMIN_USERNAME ?? "admin";
const password = process.env.SEED_ADMIN_PASSWORD;

// ============================================================
// Test State
// ============================================================

let authCookie = "";
let userId = "";

let targetId = "";
let snapshotTargetId = "";

let anomalyDetectionId = "";
let normalDetectionId = "";
let snapshotDetectionId = "";

let relatedIncidentId = "";

const createdTargetIds: string[] = [];
const createdDetectionIds: string[] = [];
const createdIncidentIds: string[] = [];

// ============================================================
// Helpers
// ============================================================

// Membuat authenticated GET request.
function authenticatedGet(path: string) {
  return request(app).get(path).set("Cookie", authCookie);
}

// Login menggunakan admin pada database test.
async function login(): Promise<string> {
  if (!password) {
    throw new Error("SEED_ADMIN_PASSWORD must be configured");
  }

  const response = await request(app).post("/api/auth/login").send({
    username,
    password,
  });

  expect(response.status).toBe(200);

  const setCookieHeader = response.headers["set-cookie"];

  if (!setCookieHeader) {
    throw new Error("Authentication cookie was not returned");
  }

  // Normalisasi header cookie.
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : [setCookieHeader];

  return cookies
    .map((cookie) => cookie.split(";")[0] ?? "")
    .filter(Boolean)
    .join("; ");
}

// Membuat target fixture.
async function createTarget(name: string, address: string): Promise<string> {
  const target = await prisma.monitoringTarget.create({
    data: {
      name,
      address,
      description: "Detection result integration test",
      probeType: "HTTPS",
      intervalSeconds: 15,
      timeoutSeconds: 5,
      isActive: true,
      createdBy: userId,
    },
    select: {
      id: true,
    },
  });

  createdTargetIds.push(target.id);

  return target.id;
}

// Membuat detection result fixture.
async function createDetection(options: {
  targetId: string;
  incidentId?: string | null;
  targetName: string;
  targetAddress: string;
  suffix: string;
  modelName?: string;
  isAnomaly: boolean;
  anomalyScore: number | null;
  windowEnd?: Date;
}) {
  const windowEnd = options.windowEnd ?? new Date();
  const windowStart = new Date(windowEnd.getTime() - 15 * 60 * 1000);

  const detection = await prisma.detectionResult.create({
    data: {
      targetId: options.targetId,
      incidentId: options.incidentId ?? null,

      runId: randomUUID(),
      idempotencyKey: `detection-test:${testRunId}:${options.suffix}`,

      targetName: options.targetName,
      targetAddress: options.targetAddress,
      targetProbeType: "HTTPS",

      modelName: options.modelName ?? "moneta-integration-model",
      modelVersion: "1.0.0",

      isAnomaly: options.isAnomaly,
      anomalyScore: options.anomalyScore,

      features: {
        latencyMean: options.isAnomaly ? 850.5 : 120.5,
        latencyMax: options.isAnomaly ? 1800 : 200,
        failureRate: options.isAnomaly ? 0.35 : 0.01,
        reasonCodes: options.isAnomaly ? ["HIGH_LATENCY"] : [],
      },

      windowStart,
      windowEnd,
    },

    select: {
      id: true,
    },
  });

  createdDetectionIds.push(detection.id);

  return detection.id;
}

// ============================================================
// Test Lifecycle
// ============================================================

beforeAll(async () => {
  authCookie = await login();

  // Mendapatkan pengguna yang digunakan saat login.
  const user = await prisma.user.findUnique({
    where: {
      username,
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new Error("Test user was not found");
  }

  userId = user.id;

  // ----------------------------------------------------------
  // Create Main Target
  // ----------------------------------------------------------

  targetId = await createTarget(
    `Detection Target ${testRunId}`,
    `https://detection-${testRunId}.example.com/`,
  );

  // ----------------------------------------------------------
  // Create Related Incident
  // ----------------------------------------------------------

  const incident = await prisma.incident.create({
    data: {
      targetId,

      targetName: `Detection Target ${testRunId}`,
      targetAddress: `https://detection-${testRunId}.example.com/`,
      targetProbeType: "HTTPS",

      title: `Detection Test Incident ${testRunId}`,
      description: "Incident for detection result integration test",
      incidentType: "TEST_HIGH_LATENCY",
      severity: "HIGH",
      status: "OPEN",

      fingerprint: `detection-test:${testRunId}:incident`,

      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
      detectionCount: 1,
    },

    select: {
      id: true,
    },
  });

  relatedIncidentId = incident.id;
  createdIncidentIds.push(incident.id);

  // ----------------------------------------------------------
  // Create Anomaly Detection
  // ----------------------------------------------------------

  anomalyDetectionId = await createDetection({
    targetId,
    incidentId: relatedIncidentId,

    targetName: `Detection Target ${testRunId}`,
    targetAddress: `https://detection-${testRunId}.example.com/`,

    suffix: "anomaly",
    isAnomaly: true,
    anomalyScore: 0.94,
  });

  // ----------------------------------------------------------
  // Create Normal Detection
  // ----------------------------------------------------------

  normalDetectionId = await createDetection({
    targetId,

    targetName: `Detection Target ${testRunId}`,
    targetAddress: `https://detection-${testRunId}.example.com/`,

    suffix: "normal",
    isAnomaly: false,
    anomalyScore: 0.05,
  });

  // ----------------------------------------------------------
  // Create Snapshot Target
  // ----------------------------------------------------------

  snapshotTargetId = await createTarget(
    `Snapshot Target ${testRunId}`,
    `https://snapshot-${testRunId}.example.com/`,
  );

  snapshotDetectionId = await createDetection({
    targetId: snapshotTargetId,

    targetName: `Snapshot Target ${testRunId}`,
    targetAddress: `https://snapshot-${testRunId}.example.com/`,

    suffix: "snapshot",
    modelName: "moneta-snapshot-model",
    isAnomaly: false,
    anomalyScore: 0.02,
  });
}, 30_000);

afterAll(async () => {
  // Bersihkan seluruh detection result yang dibuat test.
  if (createdDetectionIds.length > 0) {
    await prisma.detectionResult.deleteMany({
      where: {
        id: {
          in: createdDetectionIds,
        },
      },
    });
  }

  // Bersihkan event incident.
  if (createdIncidentIds.length > 0) {
    await prisma.incidentEvent.deleteMany({
      where: {
        incidentId: {
          in: createdIncidentIds,
        },
      },
    });

    // Bersihkan incident fixture.
    await prisma.incident.deleteMany({
      where: {
        id: {
          in: createdIncidentIds,
        },
      },
    });
  }

  // Bersihkan target fixture.
  // Target snapshot mungkin sudah dihapus oleh test.
  if (createdTargetIds.length > 0) {
    await prisma.monitoringTarget.deleteMany({
      where: {
        id: {
          in: createdTargetIds,
        },
      },
    });
  }

  // Prisma merupakan singleton bersama.
  // Jangan disconnect di setiap test file.
}, 30_000);

// ============================================================
// Detection Results Integration Tests
// ============================================================

describe("Detection Results API Integration Tests", () => {
  // ==========================================================
  // Authentication
  // ==========================================================

  it("should reject requests without authentication", async () => {
    const listResponse = await request(app).get("/api/detection-results");

    const detailResponse = await request(app).get(
      `/api/detection-results/${anomalyDetectionId}`,
    );

    expect(listResponse.status).toBe(401);
    expect(detailResponse.status).toBe(401);
  });

  // ==========================================================
  // GET /api/detection-results
  // ==========================================================

  describe("GET /api/detection-results", () => {
    it("should return paginated detection results", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?targetId=${targetId}&page=1&limit=1`,
      );

      console.error("DETECTION LIST RESPONSE:", {
        status: response.status,
        body: response.body,
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.message).toBe(
        "Detection results retrieved successfully",
      );

      const { items, pagination } = response.body.data;

      expect(items).toHaveLength(1);

      expect(pagination).toMatchObject({
        page: 1,
        limit: 1,
        totalItems: 2,
        totalPages: 2,
      });

      // Data diurutkan dari windowEnd terbaru.
      expect(items[0].targetId).toBe(targetId);
    });

    it("should filter anomaly detection results", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?targetId=${targetId}&isAnomaly=true`,
      );

      expect(response.status).toBe(200);

      const { items, pagination } = response.body.data;

      expect(pagination.totalItems).toBe(1);
      expect(items).toHaveLength(1);

      expect(items[0]).toMatchObject({
        id: anomalyDetectionId,
        isAnomaly: true,
        anomalyScore: 0.94,
      });
    });

    it("should filter normal detection results", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?targetId=${targetId}&isAnomaly=false`,
      );

      expect(response.status).toBe(200);

      const { items, pagination } = response.body.data;

      expect(pagination.totalItems).toBe(1);
      expect(items).toHaveLength(1);

      expect(items[0]).toMatchObject({
        id: normalDetectionId,
        isAnomaly: false,
        anomalyScore: 0.05,
      });
    });

    it("should filter results by incident ID", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?incidentId=${relatedIncidentId}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.items).toHaveLength(1);

      expect(response.body.data.items[0]).toMatchObject({
        id: anomalyDetectionId,
        incidentId: relatedIncidentId,
      });
    });

    it("should filter results by model name", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?modelName=moneta-integration-model&targetId=${targetId}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.pagination.totalItems).toBe(2);
    });

    it("should filter results by run ID", async () => {
      const detection = await prisma.detectionResult.findUniqueOrThrow({
        where: {
          id: anomalyDetectionId,
        },
        select: {
          runId: true,
        },
      });

      const response = await authenticatedGet(
        `/api/detection-results?runId=${detection.runId}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].id).toBe(anomalyDetectionId);
    });

    it("should filter results by analysis window date", async () => {
      const detection = await prisma.detectionResult.findUniqueOrThrow({
        where: {
          id: anomalyDetectionId,
        },
        select: {
          windowEnd: true,
        },
      });

      // Berikan rentang waktu yang mencakup detection fixture.
      const from = new Date(
        detection.windowEnd.getTime() - 60_000,
      ).toISOString();

      const to = new Date(detection.windowEnd.getTime() + 60_000).toISOString();

      const response = await authenticatedGet(
        `/api/detection-results?targetId=${targetId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.pagination.totalItems).toBeGreaterThan(0);
    });

    it("should search detection results by target name", async () => {
      const response = await authenticatedGet(
        `/api/detection-results?search=${encodeURIComponent(`Detection Target ${testRunId}`)}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.items.length).toBeGreaterThan(0);
    });

    it("should reject invalid pagination parameters", async () => {
      const response = await authenticatedGet(
        "/api/detection-results?page=0&limit=500",
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("should reject invalid boolean query values", async () => {
      const response = await authenticatedGet(
        "/api/detection-results?isAnomaly=invalid",
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("should reject invalid date ranges", async () => {
      const from = "2026-12-08T10:00:00.000Z";
      const to = "2026-12-07T10:00:00.000Z";

      const response = await authenticatedGet(
        `/api/detection-results?from=${from}&to=${to}`,
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  // ==========================================================
  // GET /api/detection-results/:id
  // ==========================================================

  describe("GET /api/detection-results/:id", () => {
    it("should retrieve anomaly detection details with target and incident", async () => {
      const response = await authenticatedGet(
        `/api/detection-results/${anomalyDetectionId}`,
      );

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.message).toBe(
        "Detection result retrieved successfully",
      );

      const detection = response.body.data;

      expect(detection).toMatchObject({
        id: anomalyDetectionId,
        targetId,
        incidentId: relatedIncidentId,
        modelName: "moneta-integration-model",
        modelVersion: "1.0.0",
        isAnomaly: true,
        anomalyScore: 0.94,
      });

      // Features harus tersedia untuk Frontend.
      expect(detection.features).toMatchObject({
        latencyMean: 850.5,
        latencyMax: 1800,
        failureRate: 0.35,
      });

      // Memastikan metadata target tersedia.
      expect(detection.target).toMatchObject({
        id: targetId,
        name: `Detection Target ${testRunId}`,
        probeType: "HTTPS",
        isActive: true,
      });

      // Memastikan incident terkait dikembalikan.
      expect(detection.incident).toMatchObject({
        id: relatedIncidentId,
        severity: "HIGH",
        status: "OPEN",
      });

      // Internal idempotency key tidak boleh diekspos.
      expect(detection).not.toHaveProperty("idempotencyKey");
    });

    it("should return 404 when detection result does not exist", async () => {
      const response = await authenticatedGet(
        "/api/detection-results/00000000-0000-4000-8000-000000000000",
      );

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);

      expect(response.body.message).toBe("Detection result not found");
    });

    it("should reject an invalid detection result UUID", async () => {
      const response = await authenticatedGet(
        "/api/detection-results/invalid-id",
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  // ==========================================================
  // Target Snapshot
  // ==========================================================

  describe("Target Snapshot", () => {
    it("should preserve target information after target deletion", async () => {
      // Hapus target melalui database untuk menguji onDelete: SetNull.
      await prisma.monitoringTarget.delete({
        where: {
          id: snapshotTargetId,
        },
      });

      const response = await authenticatedGet(
        `/api/detection-results/${snapshotDetectionId}`,
      );

      expect(response.status).toBe(200);

      const detection = response.body.data;

      // Foreign key sudah di-SetNull.
      expect(detection.targetId).toBeNull();

      // Snapshot harus mempertahankan identitas target.
      expect(detection.target).toMatchObject({
        id: null,
        name: `Snapshot Target ${testRunId}`,
        address: `https://snapshot-${testRunId}.example.com/`,
        probeType: "HTTPS",
        isActive: null,
      });
    });
  });
});
