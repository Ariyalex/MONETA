import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// ============================================================
// Schemas
// ============================================================

// Parameter ID target monitoring pada URL.

extendZodWithOpenApi(z);

const monitoringParamsSchema = z.object({
  id: z.uuid().openapi({
    description: "ID target monitoring",
    example: "01a190a6-8f90-7e7b-8af1-22f46f0c4d82",
  }),
});

// Query untuk mengambil riwayat monitoring.
const monitoringHistoryQuerySchema = z.object({
  range: z.enum(["1h", "6h", "24h", "7d", "30d"]).default("1h").openapi({
    description: "Rentang waktu riwayat metrik",
    example: "24h",
  }),

  step: z.enum(["15s", "30s", "1m", "5m", "15m", "1h"]).optional().openapi({
    description: "Interval resolusi data metrik",
    example: "1m",
  }),
});

// Representasi kondisi monitoring terbaru.
const monitoringMetricsSchema = z.object({
  targetId: z.uuid().openapi({
    description: "ID target monitoring",
  }),

  status: z.enum(["UP", "DOWN", "UNKNOWN"]).openapi({
    description: "Status monitoring target",
    example: "UP",
  }),

  probeSuccess: z.boolean().nullable().openapi({
    description: "Menunjukkan apakah probe berhasil",
    example: true,
  }),

  latencyMs: z.number().nullable().openapi({
    description: "Waktu respons target dalam milidetik",
    example: 125.45,
  }),

  exporterUp: z.boolean().openapi({
    description:
      "Menunjukkan apakah Blackbox Exporter dapat dijangkau Prometheus",
    example: true,
  }),

  httpStatusCode: z.number().nullable().openapi({
    description: "HTTP status code jika probe menggunakan HTTP atau HTTPS",
    example: 200,
  }),

  lastCheckedAt: z.string().nullable().openapi({
    description: "Waktu terakhir target diperiksa dalam format ISO 8601",
    example: "2026-12-06T08:30:00.000Z",
  }),
});

// Satu titik data dalam riwayat monitoring.
const monitoringHistoryPointSchema = z.object({
  timestamp: z.string().openapi({
    description: "Waktu pengambilan metrik dalam format ISO 8601",
    example: "2026-12-06T08:30:00.000Z",
  }),

  value: z.number().nullable().openapi({
    description: "Nilai metrik pada waktu tersebut",
    example: 125.45,
  }),
});

// Respons riwayat monitoring.
const monitoringHistorySchema = z.object({
  targetId: z.uuid(),

  range: z.string().openapi({
    description: "Rentang waktu data yang diminta",
    example: "24h",
  }),

  step: z.string().openapi({
    description: "Interval resolusi data",
    example: "1m",
  }),

  series: z.array(monitoringHistoryPointSchema).openapi({
    description: "Kumpulan titik data riwayat monitoring",
  }),
});

// ============================================================
// Response Schemas
// ============================================================

const monitoringMetricsResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: monitoringMetricsSchema,
});

const monitoringHistoryResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: monitoringHistorySchema,
});

// Format respons error API.
const monitoringErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

// ============================================================
// OpenAPI Registration
// ============================================================

export function registerMonitoringOpenAPI(registry: OpenAPIRegistry) {
  // ----------------------------------------------------------
  // Register reusable schemas
  // ----------------------------------------------------------

  registry.register("MonitoringParams", monitoringParamsSchema);

  registry.register("MonitoringHistoryQuery", monitoringHistoryQuerySchema);

  registry.register("MonitoringMetrics", monitoringMetricsSchema);

  registry.register("MonitoringHistoryPoint", monitoringHistoryPointSchema);

  registry.register("MonitoringHistory", monitoringHistorySchema);

  registry.register(
    "MonitoringMetricsResponse",
    monitoringMetricsResponseSchema,
  );

  registry.register(
    "MonitoringHistoryResponse",
    monitoringHistoryResponseSchema,
  );

  registry.register("MonitoringErrorResponse", monitoringErrorResponseSchema);

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/{id}/metrics
  // ----------------------------------------------------------

  registry.registerPath({
    method: "get",
    path: "/api/monitoring-targets/{id}/metrics",

    tags: ["Monitoring"],

    summary: "Get latest monitoring metrics",

    description:
      "Mengambil kondisi monitoring terbaru dari suatu target berdasarkan ID. " +
      "Data diperoleh dari Prometheus yang mengumpulkan metrik melalui Blackbox Exporter.",

    security: [{ cookieAuth: [] }],

    request: {
      params: monitoringParamsSchema,
    },

    responses: {
      200: {
        description: "Berhasil mengambil metrik monitoring.",
        content: {
          "application/json": {
            schema: monitoringMetricsResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Target monitoring tidak ditemukan.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },

      500: {
        description:
          "Terjadi kesalahan ketika mengambil metrik dari Prometheus.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },
    },
  });

  // ----------------------------------------------------------
  // GET /api/monitoring-targets/{id}/history
  // ----------------------------------------------------------

  registry.registerPath({
    method: "get",
    path: "/api/monitoring-targets/{id}/history",

    tags: ["Monitoring"],

    summary: "Get monitoring history",

    description:
      "Mengambil riwayat metrik dari suatu target monitoring berdasarkan ID. " +
      "Rentang waktu dan resolusi data dapat ditentukan melalui query parameter.",

    security: [{ cookieAuth: [] }],

    request: {
      params: monitoringParamsSchema,
      query: monitoringHistoryQuerySchema,
    },

    responses: {
      200: {
        description: "Berhasil mengambil riwayat monitoring.",
        content: {
          "application/json": {
            schema: monitoringHistoryResponseSchema,
          },
        },
      },

      400: {
        description: "Parameter permintaan tidak valid.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Target monitoring tidak ditemukan.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },

      500: {
        description:
          "Terjadi kesalahan ketika mengambil riwayat dari Prometheus.",
        content: {
          "application/json": {
            schema: monitoringErrorResponseSchema,
          },
        },
      },
    },
  });
}
