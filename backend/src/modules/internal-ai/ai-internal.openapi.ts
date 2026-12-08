import { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { aiDetectionBatchSchema } from "./ai-internal.schema.js";

// ============================================================
// Response Schemas
// ============================================================

// Target monitoring yang diberikan kepada AI Service.
const aiMonitoringTargetSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string(),
  probeType: z.enum(["ICMP", "HTTP", "HTTPS", "TCP"]),
  intervalSeconds: z.number().int(),
  timeoutSeconds: z.number().int(),
});

// Respons GET monitoring targets.
const activeTargetsResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.array(aiMonitoringTargetSchema),
});

// Ringkasan hasil ingestion.
const detectionSummarySchema = z.object({
  received: z.number().int(),
  createdDetections: z.number().int(),
  duplicateDetections: z.number().int(),
  createdIncidents: z.number().int(),
  updatedIncidents: z.number().int(),
  reopenedIncidents: z.number().int(),
});

// Hasil pemrosesan untuk setiap target.
const processedDetectionSchema = z.object({
  targetId: z.uuid(),
  detectionResultId: z.uuid(),
  incidentId: z.uuid().nullable(),
  isDuplicate: z.boolean(),
});

// Respons POST detection results.
const detectionBatchResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({
    runId: z.uuid(),
    evaluatedAt: z.string(),
    summary: detectionSummarySchema,
    results: z.array(processedDetectionSchema),
  }),
});

// Format error API.
const aiInternalErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  errors: z
    .array(
      z.object({
        path: z.string(),
        message: z.string(),
      }),
    )
    .optional(),
});

// ============================================================
// OpenAPI Registration
// ============================================================

export function registerAiInternalOpenAPI(registry: OpenAPIRegistry) {
  // ----------------------------------------------------------
  // Register Bearer Authentication
  // ----------------------------------------------------------

  registry.registerComponent("securitySchemes", "aiServiceBearerAuth", {
    type: "http",
    scheme: "bearer",
    description:
      "Autentikasi khusus AI Service menggunakan shared Bearer Token.",
  });

  // ----------------------------------------------------------
  // Register Reusable Schemas
  // ----------------------------------------------------------

  registry.register("AiMonitoringTarget", aiMonitoringTargetSchema);

  registry.register("AiActiveTargetsResponse", activeTargetsResponseSchema);

  registry.register("AiDetectionSummary", detectionSummarySchema);

  registry.register("AiProcessedDetection", processedDetectionSchema);

  registry.register("AiDetectionBatchResponse", detectionBatchResponseSchema);

  registry.register("AiInternalErrorResponse", aiInternalErrorResponseSchema);

  // ==========================================================
  // GET /api/internal/ai/monitoring-targets
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/internal/ai/monitoring-targets",

    tags: ["Internal AI"],

    operationId: "getAiMonitoringTargets",

    summary: "Get active monitoring targets",

    description: `
Mengambil seluruh monitoring target yang berstatus aktif.

Endpoint ini digunakan oleh AI Service untuk mendapatkan daftar
target yang perlu dianalisis.

AI Service menggunakan target ID untuk mengambil data time series
secara langsung dari Prometheus.

Endpoint hanya dapat diakses menggunakan autentikasi Bearer Token
khusus AI Service.
    `.trim(),

    security: [
      {
        aiServiceBearerAuth: [],
      },
    ],

    responses: {
      200: {
        description: "Berhasil mengambil daftar monitoring target aktif.",
        content: {
          "application/json": {
            schema: activeTargetsResponseSchema,
          },
        },
      },

      401: {
        description: "Bearer Token tidak tersedia atau tidak valid.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
            example: {
              success: false,
              message: "Invalid AI service credentials",
            },
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal pada Backend.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // POST /api/internal/ai/detection-results
  // ==========================================================

  registry.registerPath({
    method: "post",
    path: "/api/internal/ai/detection-results",

    tags: ["Internal AI"],

    operationId: "ingestAiDetectionResults",

    summary: "Submit AI detection results",

    description: `
Menerima hasil inference dari AI Service dalam satu batch.

Backend melakukan validasi terhadap payload, memeriksa monitoring
target, menyimpan DetectionResult, dan mengelola Incident serta
IncidentEvent apabila ditemukan anomali.

Backend juga menerapkan idempotency berdasarkan kombinasi runId
dan targetId sehingga pengiriman ulang batch yang sama tidak
menghasilkan detection atau incident duplikat.

AI Service tidak memiliki akses langsung ke PostgreSQL. Seluruh
operasi penyimpanan dan pengelolaan incident dilakukan oleh Backend.
    `.trim(),

    security: [
      {
        aiServiceBearerAuth: [],
      },
    ],

    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: aiDetectionBatchSchema,
            example: {
              runId: "019afc82-8c15-7b52-a826-123456789abc",
              modelName: "moneta-anomaly-detector",
              modelVersion: "1.0.0",
              evaluatedAt: "2026-12-07T01:00:00.000Z",
              window: {
                start: "2026-12-07T00:45:00.000Z",
                end: "2026-12-07T01:00:00.000Z",
              },
              results: [
                {
                  targetId: "8d0386ca-b58b-432a-b3e5-dfb35f8130f5",
                  isAnomaly: true,
                  anomalyScore: 0.94,
                  severity: "HIGH",
                  incidentType: "HIGH_LATENCY",
                  title: "High latency detected",
                  description:
                    "Response time is significantly above the normal baseline.",
                  features: {
                    latencyMean: 850.5,
                    latencyMax: 1800.0,
                    failureRate: 0.35,
                  },
                  reasonCodes: ["HIGH_LATENCY", "ELEVATED_FAILURE_RATE"],
                },
              ],
            },
          },
        },
      },
    },

    responses: {
      200: {
        description: "Hasil inference berhasil diproses.",
        content: {
          "application/json": {
            schema: detectionBatchResponseSchema,
          },
        },
      },

      400: {
        description: "Payload hasil inference tidak valid.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
            example: {
              success: false,
              message: "Invalid detection result payload",
              errors: [
                {
                  path: "results.0.severity",
                  message: "Severity is required when an anomaly is detected",
                },
              ],
            },
          },
        },
      },

      401: {
        description: "Bearer Token tidak tersedia atau tidak valid.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Monitoring target tidak ditemukan.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
            example: {
              success: false,
              message:
                "Monitoring target not found: 8d0386ca-b58b-432a-b3e5-dfb35f8130f5",
            },
          },
        },
      },

      409: {
        description: "Monitoring target tidak aktif.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
            example: {
              success: false,
              message:
                "Monitoring target is inactive: 8d0386ca-b58b-432a-b3e5-dfb35f8130f5",
            },
          },
        },
      },

      500: {
        description:
          "Terjadi kesalahan internal saat memproses hasil inference.",
        content: {
          "application/json": {
            schema: aiInternalErrorResponseSchema,
          },
        },
      },
    },
  });
}
