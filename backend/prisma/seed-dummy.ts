import { randomUUID } from "node:crypto";

import { prisma } from "../src/config/prisma";
import type { Prisma } from "../src/generated/prisma/client";

// Semua data dummy ditandai agar bisa dibedakan dari data asli:
// - incident  : fingerprint diawali DEMO_PREFIX
// - detection : features.simulated = true
const DEMO_PREFIX = "moneta-demo-v1:";

// Disamakan dengan default di ai-service/inference/config.py
const MODEL_NAME = "moneta-probe-anomaly-detector";
const MODEL_VERSION = "probe-if-1.0.0";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WINDOW = 5 * MINUTE;

const ANOMALY_INTERVAL = 30 * MINUTE; // jarak antar deteksi dalam satu insiden
const NORMAL_INTERVAL = 2 * HOUR; // jarak antar deteksi normal
const NORMAL_HISTORY = 7 * DAY; // panjang riwayat deteksi normal

// Waktu acuan seluruh data, dibulatkan ke batas window 5 menit.
const NOW = Math.floor(Date.now() / WINDOW) * WINDOW;

function seedUuid(number: number): string {
  return `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

// ==========================================
// 1. MONITORING TARGETS
// ==========================================

// Format address mengikuti hasil normalisasi backend (URL diakhiri "/").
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
    address: "https://www.google.com/",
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
    address: "http://example.com/",
    description: "Example HTTP endpoint monitoring",
    probeType: "HTTP" as const,
    intervalSeconds: 120,
    timeoutSeconds: 10,
    isActive: true,
  },
  {
    // Backend hanya menerima IP publik, jadi 192.0.2.10 tidak bisa diaktifkan.
    key: "test-tcp",
    id: seedUuid(5),
    name: "Cloudflare HTTPS Port",
    address: "1.1.1.1:443",
    description: "Cloudflare TCP port monitoring (inactive example)",
    probeType: "TCP" as const,
    intervalSeconds: 60,
    timeoutSeconds: 5,
    isActive: false,
  },
];

type SeedTarget = (typeof targets)[number];

// ==========================================
// 2. INCIDENTS
// ==========================================

// incidentType mengikuti tipe yang dihasilkan ai-service/inference/detector.py.
// detectionCount = jumlah detection result yang benar-benar dibuat.
const incidents = [
  {
    key: "incident-1",
    targetKey: "google-dns",
    title: "High Latency Detected",
    description: "Network latency exceeded the configured threshold.",
    incidentType: "HIGH_LATENCY" as const,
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
    incidentType: "INTERMITTENT_FAILURE" as const,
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
    incidentType: "TARGET_DOWN" as const,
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
    incidentType: "LATENCY_INSTABILITY" as const,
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
    incidentType: "HIGH_LATENCY" as const,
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
    incidentType: "LATENCY_INSTABILITY" as const,
    severity: "LOW" as const,
    status: "IGNORED" as const,
    daysAgo: 2,
    detectionCount: 3,
  },
  {
    // Sengaja 6 jam lalu agar ringkasan 24 jam di dashboard ada isinya.
    key: "incident-7",
    targetKey: "example-http",
    title: "HTTP Service Delay",
    description: "HTTP endpoint response time increased unexpectedly.",
    incidentType: "HIGH_LATENCY" as const,
    severity: "HIGH" as const,
    status: "OPEN" as const,
    daysAgo: 0.25,
    detectionCount: 9,
  },
  {
    key: "incident-8",
    targetKey: "example-http",
    title: "Abnormal HTTP Response",
    description: "Unusual HTTP response behavior detected.",
    incidentType: "HTTP_ERROR" as const,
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
    incidentType: "TARGET_DOWN" as const,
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
    incidentType: "LATENCY_INSTABILITY" as const,
    severity: "LOW" as const,
    status: "RESOLVED" as const,
    daysAgo: 5,
    detectionCount: 4,
  },
];

type SeedIncident = (typeof incidents)[number];

function getIncidentPeriod(incident: SeedIncident) {
  const firstSeen = NOW - incident.daysAgo * DAY;
  const lastSeen = firstSeen + (incident.detectionCount - 1) * ANOMALY_INTERVAL;
  const resolved = incident.status === "RESOLVED" ? lastSeen + 2 * HOUR : null;

  return { firstSeen, lastSeen, resolved };
}

// ==========================================
// 3. DETECTION FEATURES
// ==========================================

const BASE_LATENCY_MS = { ICMP: 20, TCP: 35, HTTP: 120, HTTPS: 140 };

const ANOMALY_SCORE = { LOW: 0.62, MEDIUM: 0.7, HIGH: 0.8, CRITICAL: 0.95 };

const REASON_CODES = {
  HIGH_LATENCY: ["LATENCY_SPIKE", "MODEL_OUTLIER"],
  LATENCY_INSTABILITY: ["LATENCY_JITTER", "MODEL_OUTLIER"],
  INTERMITTENT_FAILURE: ["ELEVATED_FAILURE_RATE"],
  HTTP_ERROR: ["ELEVATED_FAILURE_RATE", "HTTP_ERROR_STATUS"],
  TARGET_DOWN: ["TARGET_UNREACHABLE", "HIGH_FAILURE_RATE"],
};

// Nama field sama dengan extract_window_features() di ai-service.
function buildFeatures(
  target: SeedTarget,
  type: SeedIncident["incidentType"] | null,
  sample: number,
): Prisma.InputJsonObject {
  const samples = Math.ceil(WINDOW / 1000 / target.intervalSeconds);
  const isHttp = target.probeType === "HTTP" || target.probeType === "HTTPS";

  const failedProbes =
    type === "TARGET_DOWN"
      ? samples
      : type === "INTERMITTENT_FAILURE" || type === "HTTP_ERROR"
        ? Math.round(samples * 0.4)
        : 0;

  // Variasi kecil agar nilainya tidak seragam.
  const base = BASE_LATENCY_MS[target.probeType] * (1 + (sample % 5) * 0.04);
  const mean = type === "HIGH_LATENCY" ? base * 4 : base;
  const std = type === "LATENCY_INSTABILITY" ? base * 1.5 : mean * 0.08;
  const hasLatency = failedProbes < samples;
  const round = (value: number) => Number(value.toFixed(2));

  return {
    samples,
    failedProbes,
    failureRate: round(failedProbes / samples),
    maxConsecutiveFailures: failedProbes,
    latencyMeanMs: hasLatency ? round(mean) : null,
    latencyP95Ms: hasLatency ? round(mean + 1.6 * std) : null,
    latencyStdMs: hasLatency ? round(std) : null,
    timeoutMs: target.timeoutSeconds * 1000,
    httpErrorRate: isHttp
      ? type === "HTTP_ERROR"
        ? round(failedProbes / samples)
        : 0
      : null,
    lastHttpStatus: isHttp ? (type === "HTTP_ERROR" ? 503 : 200) : null,
    reasonCodes: type ? REASON_CODES[type] : [],
    simulated: true,
  };
}

// ==========================================
// 4. MAIN SEED FUNCTION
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
      "Administrator not found. Run the administrator seed first.",
    );
  }

  // Satu transaction: kalau ada yang gagal, data lama tidak ikut hilang.
  const total = await prisma.$transaction(
    async (tx) => {
      // ====================================
      // 5. HAPUS DATA DUMMY LAMA
      // ====================================

      // Hanya data dummy. Data asli dari AI service tidak tersentuh.
      // Incident event ikut terhapus lewat onDelete: Cascade.
      await tx.detectionResult.deleteMany({
        where: { features: { path: ["simulated"], equals: true } },
      });
      await tx.incident.deleteMany({
        where: { fingerprint: { startsWith: DEMO_PREFIX } },
      });

      // ====================================
      // 6. SEED MONITORING TARGETS
      // ====================================

      const targetIds = new Map<string, string>();

      for (const { key, ...target } of targets) {
        // Pakai target yang sudah ada bila address + probeType-nya sama.
        const existing = await tx.monitoringTarget.findUnique({
          where: {
            address_probeType: {
              address: target.address,
              probeType: target.probeType,
            },
          },
        });

        const saved =
          existing ??
          (await tx.monitoringTarget.upsert({
            where: { id: target.id },
            update: {
              name: target.name,
              address: target.address,
              description: target.description,
            },
            create: { ...target, createdBy: admin.id },
          }));

        targetIds.set(key, saved.id);
      }

      // ====================================
      // 7. SUSUN INCIDENTS, DETECTIONS, EVENTS
      // ====================================

      const incidentRows: Prisma.IncidentCreateManyInput[] = [];
      const detectionRows: Prisma.DetectionResultCreateManyInput[] = [];
      const eventRows: Prisma.IncidentEventCreateManyInput[] = [];

      // Snapshot target: tetap tampil walaupun target sudah dihapus.
      const snapshot = (target: SeedTarget) => ({
        targetId: targetIds.get(target.key)!,
        targetName: target.name,
        targetAddress: target.address,
        targetProbeType: target.probeType,
      });

      const addDetection = (
        target: SeedTarget,
        windowEnd: number,
        runId: string,
        sample: number,
        incident?: { id: string; data: SeedIncident },
      ) => {
        detectionRows.push({
          ...snapshot(target),
          incidentId: incident?.id ?? null,
          runId,
          idempotencyKey: `${runId}:${targetIds.get(target.key)}`,
          modelName: MODEL_NAME,
          modelVersion: MODEL_VERSION,
          isAnomaly: Boolean(incident),
          anomalyScore: Number(
            (incident
              ? ANOMALY_SCORE[incident.data.severity] + (sample % 5) * 0.01
              : 0.38 + (sample % 6) * 0.02
            ).toFixed(4),
          ),
          features: buildFeatures(
            target,
            incident?.data.incidentType ?? null,
            sample,
          ),
          windowStart: new Date(windowEnd - WINDOW),
          windowEnd: new Date(windowEnd),
          createdAt: new Date(windowEnd),
        });
      };

      incidents.forEach((incident, index) => {
        const target = targets.find((item) => item.key === incident.targetKey);

        if (!target) {
          throw new Error(`Target not found: ${incident.targetKey}`);
        }

        const incidentId = seedUuid(101 + index);
        const { firstSeen, lastSeen, resolved } = getIncidentPeriod(incident);

        incidentRows.push({
          ...snapshot(target),
          id: incidentId,
          title: incident.title,
          description: incident.description,
          incidentType: incident.incidentType,
          severity: incident.severity,
          status: incident.status,
          fingerprint: `${DEMO_PREFIX}${incident.key}`,
          firstSeenAt: new Date(firstSeen),
          lastSeenAt: new Date(lastSeen),
          resolvedAt: resolved ? new Date(resolved) : null,
          detectionCount: incident.detectionCount,
          createdAt: new Date(firstSeen),
        });

        for (let sample = 0; sample < incident.detectionCount; sample++) {
          addDetection(
            target,
            firstSeen + sample * ANOMALY_INTERVAL,
            randomUUID(),
            sample,
            { id: incidentId, data: incident },
          );
        }

        // Urutan event mengikuti alur backend: dibuat otomatis (OPEN),
        // lalu ditangani administrator sampai status akhirnya.
        eventRows.push({
          incidentId,
          eventType: "STATUS_CHANGED",
          oldStatus: null,
          newStatus: "OPEN",
          note: "Incident automatically created from AI anomaly detection",
          createdAt: new Date(firstSeen),
        });

        if (
          incident.status === "INVESTIGATING" ||
          incident.status === "RESOLVED"
        ) {
          eventRows.push(
            {
              incidentId,
              actorId: admin.id,
              eventType: "STATUS_CHANGED",
              oldStatus: "OPEN",
              newStatus: "INVESTIGATING",
              note: "Incident status updated to INVESTIGATING.",
              createdAt: new Date(firstSeen + 60 * MINUTE),
            },
            {
              incidentId,
              actorId: admin.id,
              eventType: "NOTE_ADDED",
              note: `Initial investigation started for ${incident.title}.`,
              createdAt: new Date(firstSeen + 75 * MINUTE),
            },
          );
        }

        if (resolved) {
          eventRows.push({
            incidentId,
            actorId: admin.id,
            eventType: "STATUS_CHANGED",
            oldStatus: "INVESTIGATING",
            newStatus: "RESOLVED",
            note: "Incident status updated to RESOLVED.",
            createdAt: new Date(resolved),
          });
        }

        if (incident.status === "IGNORED") {
          eventRows.push({
            incidentId,
            actorId: admin.id,
            eventType: "STATUS_CHANGED",
            oldStatus: "OPEN",
            newStatus: "IGNORED",
            note: "Incident status updated to IGNORED.",
            createdAt: new Date(lastSeen + HOUR),
          });
        }
      });

      // Deteksi normal untuk target aktif, di luar periode insiden.
      let cycle = 0;

      for (
        let time = NOW - NORMAL_HISTORY;
        time <= NOW;
        time += NORMAL_INTERVAL
      ) {
        const runId = randomUUID(); // satu run memeriksa semua target aktif

        for (const target of targets) {
          const hasIncident = incidents.some((incident) => {
            const { firstSeen, lastSeen } = getIncidentPeriod(incident);
            return (
              incident.targetKey === target.key &&
              time >= firstSeen &&
              time <= lastSeen
            );
          });

          if (target.isActive && !hasIncident) {
            addDetection(target, time, runId, cycle);
          }
        }

        cycle++;
      }

      // ====================================
      // 8. SIMPAN KE DATABASE
      // ====================================

      await tx.incident.createMany({ data: incidentRows });
      await tx.detectionResult.createMany({ data: detectionRows });
      await tx.incidentEvent.createMany({ data: eventRows });

      return {
        incidents: incidentRows.length,
        detections: detectionRows.length,
        events: eventRows.length,
      };
    },
    { timeout: 30_000 },
  );

  console.log("-----------------------------------");
  console.log("MONETA dummy data seeding completed!");
  console.log(`Monitoring Targets : ${targets.length}`);
  console.log(`Incidents          : ${total.incidents}`);
  console.log(`Detection Results  : ${total.detections}`);
  console.log(`Incident Events    : ${total.events}`);
  console.log("-----------------------------------");
}

// ==========================================
// 9. EXECUTE SEED
// ==========================================

main()
  .catch((error: unknown) => {
    console.error("Failed to seed MONETA dummy data:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
