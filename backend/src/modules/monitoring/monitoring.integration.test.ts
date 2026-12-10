import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";

// ============================================================
// Test Configuration
// ============================================================

// Target dibuat menggunakan URL yang sebelumnya sudah berhasil
// dipantau pada lingkungan MONETA.
const testRunId = Date.now();

const targetName = `Integration Test ${testRunId}`;
const targetAddress = `https://kalisa.uinsk.org/?moneta-integration-test=${testRunId}`;

const missingTargetId = "00000000-0000-4000-8000-000000000000";

// Batas waktu menunggu Prometheus menemukan target dan melakukan probe.
const PROMETHEUS_WAIT_TIMEOUT = 120_000;
const POLLING_INTERVAL = 3_000;

// Cookie autentikasi dan ID target yang dibuat untuk pengujian.
let authCookie = "";
let targetId = "";

// ============================================================
// Helpers
// ============================================================

// Memberikan jeda sebelum melakukan polling berikutnya.
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Memastikan cookie autentikasi tersedia.
async function login(): Promise<string> {
  const username = process.env.SEED_ADMIN_USERNAME ?? "admin";
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be configured before running integration tests",
    );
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

  // Normalisasi header agar mendukung string maupun array.
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : [setCookieHeader];

  // Ambil bagian name=value tanpa atribut cookie lainnya.
  return cookies
    .map((cookie) => cookie.split(";")[0] ?? "")
    .filter(Boolean)
    .join("; ");
}

// Membuat target melalui API agar proses target synchronization ikut diuji.
async function createTestTarget(): Promise<string> {
  const response = await request(app)
    .post("/api/monitoring-targets")
    .set("Cookie", authCookie)
    .send({
      name: targetName,
      address: targetAddress,
      description: "Temporary target for monitoring integration tests",
      probeType: "HTTPS",
      intervalSeconds: 15,
      timeoutSeconds: 5,
    });

  expect([200, 201]).toContain(response.status);
  expect(response.body.success).toBe(true);

  // Pastikan target benar-benar tersimpan di PostgreSQL.
  const target = await prisma.monitoringTarget.findFirst({
    where: {
      name: targetName,
    },
    select: {
      id: true,
    },
  });

  if (!target) {
    throw new Error("Created monitoring target was not found in the database");
  }

  return target.id;
}

// Menunggu sampai Prometheus menghasilkan sample probe_success.
async function waitForProbeData() {
  const deadline = Date.now() + PROMETHEUS_WAIT_TIMEOUT;

  let lastResponse: unknown = null;

  while (Date.now() < deadline) {
    const response = await request(app)
      .get(`/api/monitoring-targets/${targetId}/metrics`)
      .set("Cookie", authCookie);

    lastResponse = response.body;

    if (response.status !== 200) {
      throw new Error(
        `Metrics API returned ${response.status}: ${JSON.stringify(response.body)}`,
      );
    }

    const probeSuccess = response.body?.data?.metrics?.probeSuccess;

    // Boolean false juga merupakan data valid: probe telah dilakukan
    // tetapi target gagal dijangkau.
    if (typeof probeSuccess === "boolean") {
      return response;
    }

    await sleep(POLLING_INTERVAL);
  }

  throw new Error(
    `Prometheus did not produce probe data within ${PROMETHEUS_WAIT_TIMEOUT} ms. Last response: ${JSON.stringify(lastResponse)}`,
  );
}

// Menunggu sampai Range Query menghasilkan setidaknya satu titik data.
async function waitForHistoryData() {
  const deadline = Date.now() + PROMETHEUS_WAIT_TIMEOUT;

  let lastResponse: unknown = null;

  while (Date.now() < deadline) {
    const response = await request(app)
      .get(`/api/monitoring-targets/${targetId}/history?range=24h`)
      .set("Cookie", authCookie);

    lastResponse = response.body;

    if (response.status !== 200) {
      throw new Error(
        `History API returned ${response.status}: ${JSON.stringify(response.body)}`,
      );
    }

    const probeSuccess = response.body?.data?.series?.probeSuccess;

    if (Array.isArray(probeSuccess) && probeSuccess.length > 0) {
      return response;
    }

    await sleep(POLLING_INTERVAL);
  }

  throw new Error(
    `Prometheus history data was not available within ${PROMETHEUS_WAIT_TIMEOUT} ms. Last response: ${JSON.stringify(lastResponse)}`,
  );
}

// ============================================================
// Test Lifecycle
// ============================================================

beforeAll(async () => {
  // Login menggunakan admin yang tersedia pada test database.
  authCookie = await login();

  // Buat target sementara untuk pengujian monitoring.
  targetId = await createTestTarget();
}, 30_000);

afterAll(async () => {
  if (targetId && authCookie) {
    // Hapus target melalui API agar file target Prometheus ikut diperbarui.
    const response = await request(app)
      .delete(`/api/monitoring-targets/${targetId}`)
      .set("Cookie", authCookie);

    expect([200, 204, 404]).toContain(response.status);
  }

  // Jangan disconnect Prisma di sini karena instance dapat digunakan
  // oleh test suite lain dalam proses Vitest yang sama.
}, 30_000);

// ============================================================
// Monitoring Integration Tests
// ============================================================

describe("Monitoring API Integration Tests", () => {
  // ----------------------------------------------------------
  // Authentication
  // ----------------------------------------------------------

  it("should reject unauthenticated requests", async () => {
    const metricsResponse = await request(app).get(
      `/api/monitoring-targets/${targetId}/metrics`,
    );

    const historyResponse = await request(app).get(
      `/api/monitoring-targets/${targetId}/history?range=24h`,
    );

    expect(metricsResponse.status).toBe(401);
    expect(historyResponse.status).toBe(401);
  });

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/:id/metrics
  // ----------------------------------------------------------

  it(
    "should retrieve the latest monitoring metrics",
    async () => {
      const response = await waitForProbeData();

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe(
        "Monitoring metrics retrieved successfully",
      );

      const { target, status, metrics } = response.body.data;

      // Memastikan identitas target sesuai dengan database.
      expect(target.id).toBe(targetId);
      expect(target.name).toBe(targetName);
      expect(target.address).toBe(targetAddress);
      expect(target.probeType).toBe("HTTPS");
      expect(target.isActive).toBe(true);

      // Memastikan status monitoring termasuk status yang valid.
      expect(["UP", "DOWN", "EXPORTER_ERROR", "NO_DATA", "PAUSED"]).toContain(
        status,
      );

      // Probe berhasil atau gagal, keduanya merupakan hasil valid.
      expect(typeof metrics.probeSuccess).toBe("boolean");

      // Memastikan nilai durasi valid.
      expect(
        metrics.probeDurationSeconds === null ||
          typeof metrics.probeDurationSeconds === "number",
      ).toBe(true);

      expect(
        metrics.latencyMs === null || typeof metrics.latencyMs === "number",
      ).toBe(true);

      // HTTP status code dapat bernilai null jika belum tersedia.
      expect(
        metrics.httpStatusCode === null ||
          typeof metrics.httpStatusCode === "number",
      ).toBe(true);

      // Memastikan status exporter valid.
      expect(
        metrics.exporterUp === null || typeof metrics.exporterUp === "boolean",
      ).toBe(true);

      // Memastikan timestamp terakhir valid.
      expect(
        metrics.lastProbeAt === null ||
          !Number.isNaN(Date.parse(metrics.lastProbeAt)),
      ).toBe(true);

      // Jika probe berhasil, status target seharusnya UP,
      // kecuali exporter mengalami masalah.
      if (metrics.probeSuccess === true && metrics.exporterUp !== false) {
        expect(status).toBe("UP");
      }

      if (metrics.probeSuccess === false && metrics.exporterUp !== false) {
        expect(status).toBe("DOWN");
      }
    },
    PROMETHEUS_WAIT_TIMEOUT + 10_000,
  );

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/:id/metrics - Not Found
  // ----------------------------------------------------------

  it("should return 404 when the monitoring target does not exist", async () => {
    const response = await request(app)
      .get(`/api/monitoring-targets/${missingTargetId}/metrics`)
      .set("Cookie", authCookie);

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Monitoring target not found");
  });

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/:id/history
  // ----------------------------------------------------------

  it(
    "should retrieve monitoring history",
    async () => {
      // Pastikan target telah menghasilkan data probe terlebih dahulu.
      await waitForProbeData();

      // Tunggu sampai Prometheus menghasilkan data range query.
      const response = await waitForHistoryData();

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe(
        "Monitoring history retrieved successfully",
      );

      const { target, range, start, end, step, series } = response.body.data;

      // Memastikan identitas target.
      expect(target.id).toBe(targetId);
      expect(target.name).toBe(targetName);
      expect(target.address).toBe(targetAddress);
      expect(target.probeType).toBe("HTTPS");
      expect(target.isActive).toBe(true);

      // Memastikan metadata rentang waktu.
      expect(range).toBe("24h");
      expect(step).toBe("5m");

      expect(Number.isNaN(Date.parse(start))).toBe(false);
      expect(Number.isNaN(Date.parse(end))).toBe(false);
      expect(Date.parse(start)).toBeLessThan(Date.parse(end));

      // Pastikan seluruh kelompok metrik tersedia.
      const metricNames = [
        "probeSuccess",
        "probeDurationSeconds",
        "httpStatusCode",
        "exporterUp",
      ] as const;

      for (const metricName of metricNames) {
        const points = series[metricName];

        expect(Array.isArray(points)).toBe(true);

        for (const point of points) {
          // Timestamp harus berupa ISO 8601 yang valid.
          expect(typeof point.timestamp).toBe("string");
          expect(Number.isNaN(Date.parse(point.timestamp))).toBe(false);

          // Nilai metrik boleh berupa number atau null.
          expect(point.value === null || typeof point.value === "number").toBe(
            true,
          );
        }
      }

      // Setidaknya terdapat satu titik hasil probe.
      expect(series.probeSuccess.length).toBeGreaterThan(0);

      // Nilai probe_success hanya 0 atau 1.
      for (const point of series.probeSuccess) {
        expect([0, 1]).toContain(point.value);
      }

      // Nilai exporter_up juga hanya 0 atau 1.
      for (const point of series.exporterUp) {
        expect([0, 1]).toContain(point.value);
      }
    },
    PROMETHEUS_WAIT_TIMEOUT + 10_000,
  );

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/:id/history - Not Found
  // ----------------------------------------------------------

  it("should return 404 when the monitoring target does not exist", async () => {
    const response = await request(app)
      .get(`/api/monitoring-targets/${missingTargetId}/history?range=24h`)
      .set("Cookie", authCookie);

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Monitoring target not found");
  });
});
