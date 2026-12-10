import { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import {
  detectionResultParamsSchema,
  detectionResultListQuerySchema,
} from "./detection-result.schema.js";

// ============================================================
// Common Schemas
// ============================================================

const probeTypeSchema = z.enum(["ICMP", "HTTP", "HTTPS", "TCP"]);

const severitySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

const incidentStatusSchema = z.enum([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "IGNORED",
]);

const dateTimeSchema = z.string();

const paginationResponseSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
});

// ============================================================
// Target Schema
// ============================================================

// Mendukung target aktif maupun target yang sudah dihapus.
const detectionTargetSchema = z.object({
  id: z.uuid().nullable(),
  name: z.string().nullable(),
  address: z.string().nullable(),
  probeType: probeTypeSchema.nullable(),
  isActive: z.boolean().nullable(),
});

// ============================================================
// Incident Schema
// ============================================================

const relatedIncidentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  incidentType: z.string(),
  severity: severitySchema,
  status: incidentStatusSchema,
  firstSeenAt: dateTimeSchema,
  lastSeenAt: dateTimeSchema.nullable(),
  resolvedAt: dateTimeSchema.nullable(),
});

// ============================================================
// Detection Result Schema
// ============================================================

const detectionResultSchema = z.object({
  id: z.uuid(),

  targetId: z.uuid().nullable(),
  incidentId: z.uuid().nullable(),

  // Identitas batch inference.
  runId: z.uuid().nullable(),

  // Snapshot target.
  targetName: z.string().nullable(),
  targetAddress: z.string().nullable(),
  targetProbeType: probeTypeSchema.nullable(),

  modelName: z.string(),
  modelVersion: z.string(),

  isAnomaly: z.boolean(),
  anomalyScore: z.number().nullable(),

  features: z.record(z.string(), z.unknown()),

  windowStart: dateTimeSchema,
  windowEnd: dateTimeSchema,
  createdAt: dateTimeSchema,

  // Relasi yang dikembalikan API.
  target: detectionTargetSchema.nullable(),
  incident: relatedIncidentSchema.nullable(),
});

// ============================================================
// API Response Schemas
// ============================================================

const detectionResultListResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: z.object({
    items: z.array(detectionResultSchema),
    pagination: paginationResponseSchema,
  }),
});

const detectionResultDetailResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: detectionResultSchema,
});

const detectionResultErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  errors: z.array(z.unknown()).optional(),
});

// ============================================================
// OpenAPI Registration
// ============================================================

export function registerDetectionResultOpenAPI(registry: OpenAPIRegistry) {
  // ----------------------------------------------------------
  // Register Reusable Schemas
  // ----------------------------------------------------------

  registry.register("DetectionTarget", detectionTargetSchema);

  registry.register("DetectionRelatedIncident", relatedIncidentSchema);

  registry.register("DetectionResult", detectionResultSchema);

  registry.register("DetectionResultPagination", paginationResponseSchema);

  registry.register(
    "DetectionResultListResponse",
    detectionResultListResponseSchema,
  );

  registry.register(
    "DetectionResultDetailResponse",
    detectionResultDetailResponseSchema,
  );

  registry.register(
    "DetectionResultErrorResponse",
    detectionResultErrorResponseSchema,
  );

  // ==========================================================
  // GET /api/detection-results
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/detection-results",

    tags: ["Detection Results"],

    operationId: "getDetectionResults",

    summary: "Get detection results",

    description: `
Mengambil daftar hasil inference AI dengan pagination dan filtering.

Filter yang tersedia:
- targetId: ID monitoring target.
- incidentId: ID incident terkait.
- isAnomaly: memfilter hasil normal atau anomali.
- modelName: nama model AI.
- runId: ID satu siklus inference.
- from dan to: rentang windowEnd.
- search: pencarian nama target, alamat target, nama model, dan versi model.

Data diurutkan berdasarkan windowEnd terbaru.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      query: detectionResultListQuerySchema,
    },

    responses: {
      200: {
        description: "Detection results berhasil diambil.",
        content: {
          "application/json": {
            schema: detectionResultListResponseSchema,
          },
        },
      },

      400: {
        description: "Parameter query tidak valid.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // GET /api/detection-results/{id}
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/detection-results/{id}",

    tags: ["Detection Results"],

    operationId: "getDetectionResultById",

    summary: "Get detection result details",

    description: `
Mengambil detail satu hasil inference berdasarkan ID.

Respons mencakup:
- Metadata model AI.
- Anomaly score dan status deteksi.
- Features hasil preprocessing.
- Rentang waktu data yang dianalisis.
- Informasi target.
- Incident yang terkait, jika ada.

Apabila monitoring target sudah dihapus, informasi target
dikembalikan menggunakan snapshot yang tersimpan.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      params: detectionResultParamsSchema,
    },

    responses: {
      200: {
        description: "Detail detection result berhasil diambil.",
        content: {
          "application/json": {
            schema: detectionResultDetailResponseSchema,
          },
        },
      },

      400: {
        description: "ID detection result tidak valid.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Detection result tidak ditemukan.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: detectionResultErrorResponseSchema,
          },
        },
      },
    },
  });
}
