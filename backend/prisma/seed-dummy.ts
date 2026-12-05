
import { prisma } from "../src/config/prisma";

// Generate UUID deterministik untuk dummy data.
// ID yang sama akan digunakan setiap kali seed dijalankan.
function seedUuid(number: number): string {
  return `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

// ==========================================
// 1. MONITORING TARGETS
// ==========================================

const targets = [
  {
    key: "google-dns",
    id: seedUuid(1),
    name: "Google DNS",
    address: "8.8.8.8",
    description: "Google Public DNS monitoring target",
    probeType: "ICMP" as const,
    intervalSeconds: 60,
    timeoutSeconds: 5,
    isActive: true,
  },
  {
    key: "cloudflare-dns",
    id: seedUuid(2),
    name: "Cloudflare DNS",
    address: "1.1.1.1",
    description: "Cloudflare Public DNS monitoring target",
    probeType: "ICMP" as const,
    intervalSeconds: 60,
    timeoutSeconds: 5,
    isActive: true,
  },
  {
    key: "google-web",
    id: seedUuid(3),
    name: "Google Website",
    address: "https://www.google.com",
    description: "Google website HTTPS availability monitoring",
    probeType: "HTTPS" as const,
    intervalSeconds: 120,
    timeoutSeconds: 10,
    isActive: true,
  },
  {
    key: "example-http",
    id: seedUuid(4),
    name: "Example HTTP Server",
    address: "http://example.com",
    description: "Example HTTP endpoint monitoring",
    probeType: "HTTP" as const,
    intervalSeconds: 120,
    timeoutSeconds: 10,
    isActive: true,
  },
  {
    key: "test-tcp",
    id: seedUuid(5),
    name: "Test TCP Server",
    address: "192.0.2.10:443",
    description: "Reserved TEST-NET-1 address for simulated TCP monitoring",
    probeType: "TCP" as const,
    intervalSeconds: 60,
    timeoutSeconds: 5,
    isActive: false,
  },
];

// ==========================================
// 2. INCIDENTS
// ==========================================

const incidents = [
  {
    key: "incident-1",
    targetKey: "google-dns",
    title: "High Latency Detected",
    description: "Network latency exceeded the configured threshold.",
    incidentType: "HIGH_LATENCY",
    severity: "HIGH" as const,
    status: "INVESTIGATING" as const,
    daysAgo: 6,
    detectionCount: 12,
  },
  {
    key: "incident-2",
    targetKey: "google-dns",
    title: "Packet Loss Detected",
    description: "Unusual packet loss was detected during monitoring.",
    incidentType: "PACKET_LOSS",
    severity: "MEDIUM" as const,
    status: "RESOLVED" as const,
    daysAgo: 5,
    detectionCount: 8,
  },
  {
    key: "incident-3",
    targetKey: "cloudflare-dns",
    title: "Connection Timeout",
    description: "The monitoring target did not respond within the timeout.",
    incidentType: "CONNECTION_TIMEOUT",
    severity: "CRITICAL" as const,
    status: "OPEN" as const,
    daysAgo: 4,
    detectionCount: 15,
  },
  {
    key: "incident-4",
    targetKey: "cloudflare-dns",
    title: "Unstable Network Response",
    description: "Network response time fluctuated abnormally.",
    incidentType: "NETWORK_INSTABILITY",
    severity: "MEDIUM" as const,
    status: "INVESTIGATING" as const,
    daysAgo: 3,
    detectionCount: 6,
  },
  {
    key: "incident-5",
    targetKey: "google-web",
    title: "HTTPS Response Anomaly",
    description: "HTTPS response time exceeded the expected range.",
    incidentType: "HTTP_RESPONSE_ANOMALY",
    severity: "HIGH" as const,
    status: "RESOLVED" as const,
    daysAgo: 6,
    detectionCount: 10,
  },
  {
    key: "incident-6",
    targetKey: "google-web",
    title: "SSL Response Degradation",
    description: "Simulated HTTPS response degradation detected.",
    incidentType: "RESPONSE_DEGRADATION",
    severity: "LOW" as const,
    status: "IGNORED" as const,
    daysAgo: 2,
    detectionCount: 3,
  },
  {
    key: "incident-7",
    targetKey: "example-http",
    title: "HTTP Service Delay",
    description: "HTTP endpoint response time increased unexpectedly.",
    incidentType: "HTTP_TIMEOUT",
    severity: "HIGH" as const,
    status: "OPEN" as const,
    daysAgo: 1,
    detectionCount: 9,
  },
  {
    key: "incident-8",
    targetKey: "example-http",
    title: "Abnormal HTTP Response",
    description: "Unusual HTTP response behavior detected.",
    incidentType: "HTTP_ANOMALY",
    severity: "MEDIUM" as const,
    status: "INVESTIGATING" as const,
    daysAgo: 3,
    detectionCount: 5,
  },
  {
    key: "incident-9",
    targetKey: "test-tcp",
    title: "TCP Connection Failure",
    description: "Simulated TCP connection failure on test network.",
    incidentType: "TCP_CONNECTION_FAILURE",
    severity: "CRITICAL" as const,
    status: "OPEN" as const,
    daysAgo: 2,
    detectionCount: 20,
  },
  {
    key: "incident-10",
    targetKey: "test-tcp",
    title: "TCP Response Anomaly",
    description: "Simulated abnormal TCP connection behavior.",
    incidentType: "TCP_ANOMALY",
    severity: "LOW" as const,
    status: "RESOLVED" as const,
    daysAgo: 5,
    detectionCount: 4,
  },
];

// ==========================================
// 3. MAIN SEED FUNCTION
// ==========================================

async function main() {
  console.log("Starting MONETA dummy data seeding...");

  // Ambil administrator yang sudah dibuat oleh seed.ts.
  const adminUsername = process.env.SEED_ADMIN_USERNAME?.trim();

  if (!adminUsername) {
    throw new Error("SEED_ADMIN_USERNAME is required.");
  }

  const admin = await prisma.user.findUnique({
    where: {
      username: adminUsername,
    },
  });

  if (!admin) {
    throw new Error(
      "Administrator not found. Run the administrator seed first."
    );
  }

  // ========================================
  // 4. SEED MONITORING TARGETS
  // ========================================

  const targetIds = new Map<string, string>();

  for (const target of targets) {
    const result = await prisma.monitoringTarget.upsert({
      where: {
        id: target.id,
      },
      update: {},
      create: {
        id: target.id,
        name: target.name,
        address: target.address,
        description: target.description,
        probeType: target.probeType,
        intervalSeconds: target.intervalSeconds,
        timeoutSeconds: target.timeoutSeconds,
        isActive: target.isActive,
        createdBy: admin.id,
      },
    });

    targetIds.set(target.key, result.id);
  }

  console.log(`Monitoring targets ready: ${targets.length}`);

  // ========================================
  // 5. SEED INCIDENTS
  // ========================================

  const incidentIds = new Map<string, string>();

  for (let i = 0; i < incidents.length; i++) {
    const incident = incidents[i];
    const targetId = targetIds.get(incident.targetKey);

    if (!targetId) {
      throw new Error(`Target not found: ${incident.targetKey}`);
    }

    const fingerprint = `moneta-demo-v1:${incident.key}`;

    const firstSeenAt = daysAgo(incident.daysAgo);

    const result = await prisma.incident.upsert({
      where: {
        fingerprint,
      },
      update: {},
      create: {
        id: seedUuid(101 + i),
        targetId,
        title: incident.title,
        description: incident.description,
        incidentType: incident.incidentType,
        severity: incident.severity,
        status: incident.status,
        fingerprint,
        firstSeenAt,
        lastSeenAt: daysAgo(Math.max(0, incident.daysAgo - 0.5)),
        resolvedAt:
          incident.status === "RESOLVED"
            ? daysAgo(Math.max(0, incident.daysAgo - 1))
            : null,
        detectionCount: incident.detectionCount,
      },
    });

    incidentIds.set(incident.key, result.id);
  }

  console.log(`Incidents ready: ${incidents.length}`);

  // ========================================
  // 6. SEED DETECTION RESULTS
  // ========================================

  let detectionCount = 0;

  for (let targetIndex = 0; targetIndex < targets.length; targetIndex++) {
    const target = targets[targetIndex];
    const targetId = targetIds.get(target.key);

    if (!targetId) {
      throw new Error(`Target not found: ${target.key}`);
    }

    const targetIncidents = incidents.filter(
      (incident) => incident.targetKey === target.key
    );

    // Setiap target menghasilkan 6 detection results.
    for (let sample = 0; sample < 6; sample++) {
      const isAnomaly = sample < 2;

      const linkedIncident = isAnomaly
        ? targetIncidents[sample]
        : null;

      const incidentId = linkedIncident
        ? incidentIds.get(linkedIncident.key) ?? null
        : null;

      const windowEnd = daysAgo(
        Math.max(0, 6 - targetIndex - sample * 0.2)
      );

      const windowStart = new Date(
        windowEnd.getTime() - 5 * 60 * 1000
      );

      const resultNumber =
        targetIndex * 6 + sample;

      await prisma.detectionResult.upsert({
        where: {
          id: seedUuid(201 + resultNumber),
        },
        update: {},
        create: {
          id: seedUuid(201 + resultNumber),
          targetId,
          incidentId,
          modelName: "IsolationForest",
          modelVersion: "1.0.0",
          isAnomaly,
          anomalyScore: isAnomaly
            ? 0.85 + sample * 0.05
            : 0.05 + sample * 0.02,
          features: {
            latencyMs: isAnomaly
              ? 450 + targetIndex * 50
              : 30 + sample * 5,
            packetLoss: isAnomaly
              ? 15 + targetIndex * 5
              : 0,
            jitterMs: isAnomaly
              ? 80 + targetIndex * 10
              : 5 + sample,
            responseTimeMs: isAnomaly
              ? 1200 + targetIndex * 100
              : 100 + sample * 20,
            sampleNumber: sample + 1,
            targetName: target.name,
            simulated: true,
          },
          windowStart,
          windowEnd,
        },
      });

      detectionCount++;
    }
  }

  console.log(`Detection results ready: ${detectionCount}`);

  // ========================================
  // 7. SEED INCIDENT EVENTS
  // ========================================

  let eventCount = 0;

  for (let i = 0; i < incidents.length; i++) {
    const incident = incidents[i];
    const incidentId = incidentIds.get(incident.key);

    if (!incidentId) {
      throw new Error(`Incident not found: ${incident.key}`);
    }

    // Event pertama: catatan awal.
    await prisma.incidentEvent.upsert({
      where: {
        id: seedUuid(301 + i * 2),
      },
      update: {},
      create: {
        id: seedUuid(301 + i * 2),
        incidentId,
        actorId: admin.id,
        eventType: "NOTE_ADDED",
        note: `Initial investigation started for ${incident.title}.`,
        createdAt: daysAgo(
          Math.max(0, incident.daysAgo - 0.5)
        ),
      },
    });

    // Event kedua: perubahan status.
    await prisma.incidentEvent.upsert({
      where: {
        id: seedUuid(302 + i * 2),
      },
      update: {},
      create: {
        id: seedUuid(302 + i * 2),
        incidentId,
        actorId: admin.id,
        eventType: "STATUS_CHANGED",
        oldStatus:
          incident.status === "OPEN"
            ? "INVESTIGATING"
            : "OPEN",
        newStatus: incident.status,
        note: `Incident status updated to ${incident.status}.`,
        createdAt: daysAgo(
          Math.max(0, incident.daysAgo - 0.25)
        ),
      },
    });

    eventCount += 2;
  }

  console.log(`Incident events ready: ${eventCount}`);

  console.log("-----------------------------------");
  console.log("MONETA dummy data seeding completed!");
  console.log(`Monitoring Targets : ${targets.length}`);
  console.log(`Incidents          : ${incidents.length}`);
  console.log(`Detection Results  : ${detectionCount}`);
  console.log(`Incident Events    : ${eventCount}`);
  console.log("-----------------------------------");
}

// ==========================================
// 8. EXECUTE SEED
// ==========================================

main()
  .catch((error: unknown) => {
    console.error("Failed to seed MONETA dummy data:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

