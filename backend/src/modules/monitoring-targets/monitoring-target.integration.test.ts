import { afterAll, beforeAll, describe, expect, it, afterEach } from "vitest";

import request from "supertest";
import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";

const agent = request.agent(app);

const TEST_ADDRESS = "1.1.1.1";

const ADMIN_USERNAME = process.env.SEED_ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;

const TEST_DESCRIPTION = "Target khusus integration testing";

const validTargetPayload = {
  name: "MONETA Intergration Test",
  address: TEST_ADDRESS,
  description: TEST_DESCRIPTION,
  probeType: "ICMP" as const,
  intervalSeconds: 30,
  timeoutSeconds: 5,
};

// test helper

// menghapus target testing berdasarkan address dan probetype
async function cleanupTestTargets() {
  await prisma.monitoringTarget.deleteMany({
    where: {
      description: TEST_DESCRIPTION,
    },
  });
}

// membuat target melalui http api
// fungsi ini memastikan response sukses.
async function createTestTarget(): Promise<string> {
  const response = await agent
    .post("/api/monitoring-targets")
    .send(validTargetPayload);

  expect(
    response.status,
    `Create target failed: ${JSON.stringify(response.body, null, 2)}`,
  ).toBe(201);
  return response.body.data.target.id as string;
}

// test setup

beforeAll(async () => {
  // pastikan kredensial test tersedia
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
    throw new Error("SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD are required");
  }

  //   bersihkan data test yang mungkin tersisa
  await cleanupTestTargets();

  //   login administrator untuk mendapatkan httponly cookie
  const loginResponse = await agent.post("/api/auth/login").send({
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
  });
  expect(loginResponse.status).toBe(200);
});

afterEach(async () => {
  await cleanupTestTargets();
});

afterAll(async () => {
  await cleanupTestTargets();
  await prisma.$disconnect();
});

// auth test
describe("Monitoring target authentication", () => {
  it("should reject request without auth", async () => {
    const response = await request(app).get("/api/monitoring-targets");

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });
});

// get all tests

describe("GET /api/monitoring-targets", () => {
  it("should retrieve monitoring targets", async () => {
    const response = await agent.get("/api/monitoring-targets").query({
      page: 1,
      limit: 10,
      isActive: true,
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data).toHaveProperty("items");
    expect(response.body.data).toHaveProperty("pagination");

    expect(response.body.data.pagination.page).toBe(1);
    expect(response.body.data.pagination.limit).toBe(10);
  });

  it("should reject invalid pagination parameters", async () => {
    const response = await agent.get("/api/monitoring-targets").query({
      page: 0,
      limit: 500,
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });
});

// create tests
describe("POST /api/monitoring-targets", () => {
  it("should create a monitoring target", async () => {
    const response = await agent
      .post("/api/monitoring-targets")
      .send(validTargetPayload);

    expect(
      response.status,
      `Create target failed: ${JSON.stringify(response.body, null, 2)}`,
    ).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.data.target).toMatchObject({
      name: validTargetPayload.name,
      address: validTargetPayload.address,
      probeType: "ICMP",
      intervalSeconds: 30,
      timeoutSeconds: 5,
      isActive: true,
    });

    const savedTarget = await prisma.monitoringTarget.findUnique({
      where: {
        id: response.body.data.target.id,
      },
    });

    expect(savedTarget).not.toBeNull();
    expect(savedTarget?.createdBy).toBeDefined();
  });

  it("should reject duplicate monitoring targets", async () => {
    await createTestTarget();
    const response = await agent
      .post("/api/monitoring-targets")
      .send(validTargetPayload);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
  });

  it("should reject private IP addresses", async () => {
    const response = await agent.post("/api/monitoring-targets").send({
      ...validTargetPayload,
      name: "private IP Test",
      address: "192.168.1.10",
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("should reject invalid probe address combinations", async () => {
    const response = await agent.post("/api/monitoring-targets").send({
      ...validTargetPayload,
      name: "Invalid probe type",
      probeType: "HTTP",
      address: "https://example.com",
    });

    expect(response.status).toBe(400);
  });
});

// get by id tests
describe("GET /api/monitoring-targets/:id", () => {
  it("should retrieve a target by id", async () => {
    const targetId = await createTestTarget();

    const response = await agent.get(`/api/monitoring-targets/${targetId}`);

    expect(response.status).toBe(200);
    expect(response.body.data.target.id).toBe(targetId);
  });

  it("should reject invalid UUID", async () => {
    const response = await agent.get("/api/monitoring-targets/invalid-id");

    expect(response.status).toBe(400);
  });
});

// update test
describe("PATCH /api/monitoring-targets/:id", () => {
  it("should update target configuration", async () => {
    const targetId = await createTestTarget();

    const response = await agent
      .patch(`/api/monitoring-targets/${targetId}`)
      .send({
        name: "Updated MONETA Integration Test",
        intervalSeconds: 60,
      });

    expect(response.status).toBe(200);

    expect(response.body.data.target).toMatchObject({
      id: targetId,
      name: "Updated MONETA Integration Test",
      intervalSeconds: 60,
      timeoutSeconds: 5,
    });
  });

  it("should reject an empty update request", async () => {
    const targetId = await createTestTarget();

    const response = await agent
      .patch(`/api/monitoring-targets/${targetId}`)
      .send({});

    expect(response.status).toBe(400);
  });

  it("should reject invalid combined configuration", async () => {
    const targetId = await createTestTarget();

    const response = await agent
      .patch(`/api/monitoring-targets/${targetId}`)
      .send({
        probeType: "HTTPS",
      });

    expect(
      response.status,
      `Update target failed: ${JSON.stringify(response.body, null, 2)}`,
    ).toBe(400);
  });
});

// update status test
describe("PATCH /api/monitoring-targets/:id/status", () => {
  it("should deactivate a monitoring target", async () => {
    const targetId = await createTestTarget();

    const response = await agent
      .patch(`/api/monitoring-targets/${targetId}/status`)
      .send({
        isActive: false,
      });

    expect(response.status).toBe(200);
    expect(
      response.body.data.target.isActive,
      `Update target response body: ${JSON.stringify(response.body, null, 2)}`,
    ).toBe(false);
  });

  it("should reactivate a monitoring target", async () => {
    const targetId = await createTestTarget();

    await agent.patch(`/api/monitoring-targets/${targetId}/status`).send({
      isActive: false,
    });

    const response = await agent
      .patch(`/api/monitoring-targets/${targetId}/status`)
      .send({
        isActive: true,
      });

    expect(response.status).toBe(200);
    expect(
      response.body.data.target.isActive,
      `Update target response body: ${JSON.stringify(response.body, null, 2)}`,
    ).toBe(true);
  });
});

// delete test
describe("DELETE /api/monitoring-targets/:id", () => {
  it("should delete target", async () => {
    const targetId = await createTestTarget();

    const response = await agent.delete(`/api/monitoring-targets/${targetId}`);

    expect(response.status).toBe(200);

    const deletedTarget = await prisma.monitoringTarget.findUnique({
      where: {
        id: targetId,
      },
    });

    expect(deletedTarget).toBeNull();
  });

  it("should return 404 when accessing deleted target", async () => {
    const targetId = await createTestTarget();

    await agent.delete(`/api/monitoring-targets/${targetId}`);

    const response = await agent.get(`/api/monitoring-targets/${targetId}`);

    expect(response.status).toBe(404);
  });
});
