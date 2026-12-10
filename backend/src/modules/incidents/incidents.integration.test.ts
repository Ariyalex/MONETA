import { randomUUID } from "node:crypto";

import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";

// ============================================================
// Test Configuration
// ============================================================

const testRunId = randomUUID().replaceAll("-", "");

const testUsername = process.env.SEED_ADMIN_USERNAME ?? "admin";
const testPassword = process.env.SEED_ADMIN_PASSWORD;

const missingIncidentId = "00000000-0000-4000-8000-000000000000";

// ============================================================
// Test State
// ============================================================

let authCookie = "";
let actorId = "";
let targetId = "";
let snapshotTargetId = "";

const createdIncidentIds: string[] = [];
const createdTargetIds: string[] = [];

// Fixture incidents.
let openHighIncidentId = "";
let investigatingMediumIncidentId = "";
let resolvedCriticalIncidentId = "";
let snapshotIncidentId = "";

const searchPrefix = `IncidentTest ${testRunId}`;

// ============================================================
// Helpers
// ============================================================

// Membentuk request dengan cookie autentikasi pengguna.
function authenticatedGet(path: string) {
  return request(app).get(path).set("Cookie", authCookie);
}

function authenticatedPatch(path: string) {
  return request(app).patch(path).set("Cookie", authCookie);
}

function authenticatedPost(path: string) {
  return request(app).post(path).set("Cookie", authCookie);
}

// Login menggunakan admin yang telah di-seed pada test database.
async function login(): Promise<string> {
  if (!testPassword) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be configured before running incident integration tests",
    );
  }

  const response = await request(app).post("/api/auth/login").send({
    username: testUsername,
    password: testPassword,
  });

  expect(response.status).toBe(200);

  const setCookieHeader = response.headers["set-cookie"];

  if (!setCookieHeader) {
    throw new Error("Authentication cookie was not returned");
  }

  // Normalisasi agar mendukung string maupun array.
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : [setCookieHeader];

  return cookies
    .map((cookie) => cookie.split(";")[0] ?? "")
    .filter(Boolean)
    .join("; ");
}

// Membuat target khusus untuk integration test.
async function createTestTarget(
  name: string,
  address: string,
): Promise<string> {
  const target = await prisma.monitoringTarget.create({
    data: {
      name,
      address,
      description: "Temporary target for incident integration testing",
      probeType: "HTTPS",
      intervalSeconds: 15,
      timeoutSeconds: 5,
      isActive: true,
      createdBy: actorId,
    },
    select: {
      id: true,
    },
  });

  createdTargetIds.push(target.id);

  return target.id;
}

// Membuat incident fixture secara langsung pada test database.
async function createTestIncident(options: {
  suffix: string;
  targetId: string;
  title?: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "OPEN" | "INVESTIGATING" | "RESOLVED" | "IGNORED";
  firstSeenAt?: Date;
}) {
  const firstSeenAt = options.firstSeenAt ?? new Date();

  const incident = await prisma.incident.create({
    data: {
      targetId: options.targetId,

      // Snapshot identitas target.
      targetName: "Incident Test Target",
      targetAddress: "https://incident-test.example.com/",
      targetProbeType: "HTTPS",

      title: options.title ?? `${searchPrefix} ${options.suffix}`,

      description: `Test incident ${options.suffix}`,
      incidentType: `TEST_${options.suffix}`,
      severity: options.severity,
      status: options.status,

      fingerprint: `incident-test:${testRunId}:${options.suffix}`,

      firstSeenAt,
      lastSeenAt: firstSeenAt,

      // Incident yang sudah resolved wajib memiliki resolvedAt.
      resolvedAt: options.status === "RESOLVED" ? new Date() : null,

      detectionCount: 1,
    },
  });

  createdIncidentIds.push(incident.id);

  return incident;
}

// ============================================================
// Test Lifecycle
// ============================================================

beforeAll(async () => {
  // Login terlebih dahulu.
  authCookie = await login();

  // Ambil identitas pengguna yang sedang digunakan.
  const user = await prisma.user.findUnique({
    where: {
      username: testUsername,
    },
    select: {
      id: true,
    },
  });

  if (!user) {
    throw new Error("Test user not found");
  }

  actorId = user.id;

  // ----------------------------------------------------------
  // Main Target
  // ----------------------------------------------------------

  targetId = await createTestTarget(
    `Incident Target ${testRunId}`,
    `https://incident-${testRunId}.example.com/`,
  );

  const now = Date.now();

  // Incident OPEN dengan severity HIGH.
  const openHigh = await createTestIncident({
    suffix: "OPEN_HIGH",
    targetId,
    severity: "HIGH",
    status: "OPEN",
    firstSeenAt: new Date(now - 60_000),
  });

  openHighIncidentId = openHigh.id;

  // Incident INVESTIGATING dengan severity MEDIUM.
  const investigatingMedium = await createTestIncident({
    suffix: "INVESTIGATING_MEDIUM",
    targetId,
    severity: "MEDIUM",
    status: "INVESTIGATING",
    firstSeenAt: new Date(now - 120_000),
  });

  investigatingMediumIncidentId = investigatingMedium.id;

  // Incident RESOLVED dengan severity CRITICAL.
  const resolvedCritical = await createTestIncident({
    suffix: "RESOLVED_CRITICAL",
    targetId,
    severity: "CRITICAL",
    status: "RESOLVED",
    firstSeenAt: new Date(now - 180_000),
  });

  resolvedCriticalIncidentId = resolvedCritical.id;

  // ----------------------------------------------------------
  // Detection Result Fixture
  // ----------------------------------------------------------

  // Menambahkan detection result untuk pengujian detail incident.
  await prisma.detectionResult.create({
    data: {
      targetId,
      incidentId: openHighIncidentId,

      runId: randomUUID(),
      idempotencyKey: `incident-test:${testRunId}:detail-detection`,

      targetName: `Incident Target ${testRunId}`,
      targetAddress: `https://incident-${testRunId}.example.com/`,
      targetProbeType: "HTTPS",

      modelName: "moneta-anomaly-detector",
      modelVersion: "1.0.0",

      isAnomaly: true,
      anomalyScore: 0.94,

      features: {
        latencyMean: 850.5,
        latencyMax: 1800,
        failureRate: 0.35,
        reasonCodes: ["HIGH_LATENCY"],
      },

      windowStart: new Date(now - 15 * 60_000),
      windowEnd: new Date(now),
    },
  });

  // ----------------------------------------------------------
  // Snapshot Target Fixture
  // ----------------------------------------------------------

  snapshotTargetId = await createTestTarget(
    `Snapshot Target ${testRunId}`,
    `https://snapshot-${testRunId}.example.com/`,
  );

  const snapshotIncident = await prisma.incident.create({
    data: {
      targetId: snapshotTargetId,

      targetName: `Snapshot Target ${testRunId}`,
      targetAddress: `https://snapshot-${testRunId}.example.com/`,
      targetProbeType: "HTTPS",

      title: `Snapshot incident ${testRunId}`,
      description: "Incident used to test target deletion",
      incidentType: "TEST_TARGET_DELETION",
      severity: "HIGH",
      status: "OPEN",

      fingerprint: `incident-test:${testRunId}:SNAPSHOT`,

      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
      detectionCount: 1,
    },
  });

  snapshotIncidentId = snapshotIncident.id;
  createdIncidentIds.push(snapshotIncident.id);
}, 30_000);

afterAll(async () => {
  // Hapus seluruh event dari incident test.
  if (createdIncidentIds.length > 0) {
    await prisma.incidentEvent.deleteMany({
      where: {
        incidentId: {
          in: createdIncidentIds,
        },
      },
    });

    // Hapus detection result yang terkait dengan incident test.
    await prisma.detectionResult.deleteMany({
      where: {
        incidentId: {
          in: createdIncidentIds,
        },
      },
    });

    // Hapus incident.
    await prisma.incident.deleteMany({
      where: {
        id: {
          in: createdIncidentIds,
        },
      },
    });
  }

  // Hapus target test setelah incident dibersihkan.
  if (createdTargetIds.length > 0) {
    await prisma.monitoringTarget.deleteMany({
      where: {
        id: {
          in: createdTargetIds,
        },
      },
    });
  }

  // Prisma merupakan singleton yang digunakan test lain.
  // Jangan disconnect pada setiap test file.
}, 30_000);

// ============================================================
// Incident Integration Tests
// ============================================================

describe("Incident API Integration Tests", () => {
  // ==========================================================
  // Authentication
  // ==========================================================

  it("should reject requests without authentication", async () => {
    const response = await request(app).get("/api/incidents");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  // ==========================================================
  // GET /api/incidents
  // ==========================================================

  describe("GET /api/incidents", () => {
    it("should return paginated incidents", async () => {
      const response = await authenticatedGet(
        `/api/incidents?search=${encodeURIComponent(searchPrefix)}&page=1&limit=2`,
      );

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.message).toBe("Incidents retrieved successfully");

      const { items, pagination } = response.body.data;

      expect(Array.isArray(items)).toBe(true);
      expect(items).toHaveLength(2);

      expect(pagination).toMatchObject({
        page: 1,
        limit: 2,
        totalItems: 3,
        totalPages: 2,
      });
    });

    it("should filter incidents by status and severity", async () => {
      const response = await authenticatedGet(
        `/api/incidents?search=${encodeURIComponent(searchPrefix)}&status=OPEN&severity=HIGH`,
      );

      expect(response.status).toBe(200);

      const { items, pagination } = response.body.data;

      expect(items).toHaveLength(1);
      expect(pagination.totalItems).toBe(1);

      expect(items[0]).toMatchObject({
        id: openHighIncidentId,
        status: "OPEN",
        severity: "HIGH",
      });
    });

    it("should filter incidents by target ID", async () => {
      const response = await authenticatedGet(
        `/api/incidents?search=${encodeURIComponent(searchPrefix)}&targetId=${targetId}`,
      );

      expect(response.status).toBe(200);

      for (const incident of response.body.data.items) {
        expect(incident.targetId).toBe(targetId);
      }
    });

    it("should filter incidents by firstSeenAt date range", async () => {
      const from = new Date(Date.now() - 10 * 60_000).toISOString();
      const to = new Date(Date.now() + 60_000).toISOString();

      const response = await authenticatedGet(
        `/api/incidents?search=${encodeURIComponent(searchPrefix)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );

      expect(response.status).toBe(200);

      expect(response.body.data.items.length).toBeGreaterThan(0);
    });

    it("should reject invalid pagination parameters", async () => {
      const response = await authenticatedGet(
        "/api/incidents?page=0&limit=500",
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("should reject an invalid date range", async () => {
      const from = "2026-12-08T10:00:00.000Z";
      const to = "2026-12-07T10:00:00.000Z";

      const response = await authenticatedGet(
        `/api/incidents?from=${from}&to=${to}`,
      );

      expect(response.status).toBe(400);
    });
  });

  // ==========================================================
  // GET /api/incidents/:id
  // ==========================================================

  describe("GET /api/incidents/:id", () => {
    it("should retrieve incident details with target and detections", async () => {
      const response = await authenticatedGet(
        `/api/incidents/${openHighIncidentId}`,
      );

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const incident = response.body.data;

      expect(incident).toMatchObject({
        id: openHighIncidentId,
        targetId,
        severity: "HIGH",
        status: "OPEN",
        detectionCount: 1,
      });

      // Target relation harus tersedia.
      expect(incident.target).toMatchObject({
        id: targetId,
        probeType: "HTTPS",
        isActive: true,
      });

      // Detection result harus ikut ditampilkan.
      expect(incident.detectionResults).toHaveLength(1);

      expect(incident.detectionResults[0]).toMatchObject({
        modelName: "moneta-anomaly-detector",
        modelVersion: "1.0.0",
        isAnomaly: true,
        anomalyScore: 0.94,
      });

      expect(incident._count).toMatchObject({
        detectionResults: 1,
      });
    });

    it("should return 404 when incident does not exist", async () => {
      const response = await authenticatedGet(
        `/api/incidents/${missingIncidentId}`,
      );

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe("Incident not found");
    });

    it("should reject an invalid incident UUID", async () => {
      const response = await authenticatedGet("/api/incidents/invalid-id");

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  // ==========================================================
  // PATCH /api/incidents/:id/status
  // ==========================================================

  describe("PATCH /api/incidents/:id/status", () => {
    it("should change OPEN incident to INVESTIGATING", async () => {
      const response = await authenticatedPatch(
        `/api/incidents/${openHighIncidentId}/status`,
      ).send({
        status: "INVESTIGATING",
        note: "Investigation started by integration test",
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      expect(response.body.data.changed).toBe(true);

      expect(response.body.data.incident).toMatchObject({
        id: openHighIncidentId,
        status: "INVESTIGATING",
        resolvedAt: null,
      });

      // Pastikan event tercatat oleh pengguna yang login.
      const event = await prisma.incidentEvent.findFirst({
        where: {
          incidentId: openHighIncidentId,
          eventType: "STATUS_CHANGED",
          oldStatus: "OPEN",
          newStatus: "INVESTIGATING",
        },
      });

      expect(event).toMatchObject({
        actorId,
        oldStatus: "OPEN",
        newStatus: "INVESTIGATING",
        note: "Investigation started by integration test",
      });
    });

    it("should not create a duplicate event when status is unchanged", async () => {
      const eventCountBefore = await prisma.incidentEvent.count({
        where: {
          incidentId: openHighIncidentId,
        },
      });

      const response = await authenticatedPatch(
        `/api/incidents/${openHighIncidentId}/status`,
      ).send({
        status: "INVESTIGATING",
      });

      expect(response.status).toBe(200);
      expect(response.body.data.changed).toBe(false);

      const eventCountAfter = await prisma.incidentEvent.count({
        where: {
          incidentId: openHighIncidentId,
        },
      });

      expect(eventCountAfter).toBe(eventCountBefore);
    });

    it("should resolve and reopen an incident correctly", async () => {
      // Resolve incident.
      const resolveResponse = await authenticatedPatch(
        `/api/incidents/${openHighIncidentId}/status`,
      ).send({
        status: "RESOLVED",
        note: "Problem has been resolved",
      });

      expect(resolveResponse.status).toBe(200);

      expect(resolveResponse.body.data.incident.status).toBe("RESOLVED");

      expect(resolveResponse.body.data.incident.resolvedAt).not.toBeNull();

      // Reopen incident.
      const reopenResponse = await authenticatedPatch(
        `/api/incidents/${openHighIncidentId}/status`,
      ).send({
        status: "OPEN",
        note: "The problem has occurred again",
      });

      expect(reopenResponse.status).toBe(200);

      expect(reopenResponse.body.data.incident).toMatchObject({
        id: openHighIncidentId,
        status: "OPEN",
        resolvedAt: null,
      });

      // Pastikan kedua event tercatat.
      const events = await prisma.incidentEvent.findMany({
        where: {
          incidentId: openHighIncidentId,
          eventType: "STATUS_CHANGED",
        },
      });

      expect(
        events.some(
          (event) =>
            event.oldStatus === "INVESTIGATING" &&
            event.newStatus === "RESOLVED",
        ),
      ).toBe(true);

      expect(
        events.some(
          (event) =>
            event.oldStatus === "RESOLVED" && event.newStatus === "OPEN",
        ),
      ).toBe(true);
    });

    it("should reject an invalid status transition", async () => {
      const response = await authenticatedPatch(
        `/api/incidents/${resolvedCriticalIncidentId}/status`,
      ).send({
        status: "INVESTIGATING",
      });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
    });

    it("should reject an invalid status value", async () => {
      const response = await authenticatedPatch(
        `/api/incidents/${investigatingMediumIncidentId}/status`,
      ).send({
        status: "PENDING",
      });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("should return 404 when updating a nonexistent incident", async () => {
      const response = await authenticatedPatch(
        `/api/incidents/${missingIncidentId}/status`,
      ).send({
        status: "OPEN",
      });

      expect(response.status).toBe(404);
    });
  });

  // ==========================================================
  // POST /api/incidents/:id/notes
  // ==========================================================

  describe("POST /api/incidents/:id/notes", () => {
    it("should add an incident note", async () => {
      const note = "Checked network connectivity during investigation.";

      const response = await authenticatedPost(
        `/api/incidents/${openHighIncidentId}/notes`,
      ).send({
        note,
      });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);

      expect(response.body.data).toMatchObject({
        incidentId: openHighIncidentId,
        actorId,
        eventType: "NOTE_ADDED",
        note,
      });

      expect(response.body.data.actor).toMatchObject({
        id: actorId,
        username: testUsername,
      });
    });

    it("should reject an empty note", async () => {
      const response = await authenticatedPost(
        `/api/incidents/${openHighIncidentId}/notes`,
      ).send({
        note: "   ",
      });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("should return 404 when adding a note to a nonexistent incident", async () => {
      const response = await authenticatedPost(
        `/api/incidents/${missingIncidentId}/notes`,
      ).send({
        note: "This incident does not exist",
      });

      expect(response.status).toBe(404);
    });
  });

  // ==========================================================
  // GET /api/incidents/:id/events
  // ==========================================================

  describe("GET /api/incidents/:id/events", () => {
    it("should retrieve the incident event timeline", async () => {
      const response = await authenticatedGet(
        `/api/incidents/${openHighIncidentId}/events?page=1&limit=20`,
      );

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const { items, pagination } = response.body.data;

      expect(Array.isArray(items)).toBe(true);
      expect(items.length).toBeGreaterThanOrEqual(4);

      expect(pagination.page).toBe(1);

      // Memastikan event status dan note tersedia.
      expect(
        items.some(
          (event: { eventType: string }) =>
            event.eventType === "STATUS_CHANGED",
        ),
      ).toBe(true);

      expect(
        items.some(
          (event: { eventType: string }) => event.eventType === "NOTE_ADDED",
        ),
      ).toBe(true);

      // Event pengguna harus memiliki informasi actor.
      const userEvent = items.find(
        (event: { actorId: string | null }) => event.actorId === actorId,
      );

      expect(userEvent).toBeDefined();
      expect(userEvent.actor.username).toBe(testUsername);
    });

    it("should return 404 for a nonexistent incident", async () => {
      const response = await authenticatedGet(
        `/api/incidents/${missingIncidentId}/events`,
      );

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("should reject invalid event pagination", async () => {
      const response = await authenticatedGet(
        `/api/incidents/${openHighIncidentId}/events?page=0&limit=500`,
      );

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  // ==========================================================
  // Snapshot After Target Deletion
  // ==========================================================

  describe("Target Snapshot", () => {
    it("should preserve target identity after monitoring target is deleted", async () => {
      // Hapus target melalui Prisma untuk menguji FK onDelete: SetNull.
      await prisma.monitoringTarget.delete({
        where: {
          id: snapshotTargetId,
        },
      });

      const response = await authenticatedGet(
        `/api/incidents/${snapshotIncidentId}`,
      );

      expect(response.status).toBe(200);

      const incident = response.body.data;

      // Relasi target sudah terhapus.
      expect(incident.targetId).toBeNull();

      // Identitas target tetap tersedia melalui snapshot.
      expect(incident.target).toMatchObject({
        id: null,
        name: `Snapshot Target ${testRunId}`,
        address: `https://snapshot-${testRunId}.example.com/`,
        probeType: "HTTPS",
        isActive: null,
      });
    });
  });
});
