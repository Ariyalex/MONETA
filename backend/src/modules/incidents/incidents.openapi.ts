import { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import {
  incidentParamsSchema,
  incidentListQuerySchema,
  incidentEventsQuerySchema,
  updateIncidentStatusSchema,
  createIncidentNoteSchema,
} from "./incidents.schema.js";

// ============================================================
// Common Schemas
// ============================================================

const severitySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

const statusSchema = z.enum(["OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"]);

const probeTypeSchema = z.enum(["ICMP", "HTTP", "HTTPS", "TCP"]);

const eventTypeSchema = z.enum([
  "STATUS_CHANGED",
  "SEVERITY_CHANGED",
  "NOTE_ADDED",
  "NOTE_CHANGED",
]);

const dateTimeSchema = z.string();

const paginationResponseSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
});

// ============================================================
// Target Snapshot
// ============================================================

// Mendukung target yang masih tersedia maupun yang telah dihapus.
const incidentTargetSchema = z.object({
  id: z.uuid().nullable(),
  name: z.string().nullable(),
  address: z.string().nullable(),
  probeType: probeTypeSchema.nullable(),
  isActive: z.boolean().nullable(),
});

// ============================================================
// Detection Result Schema
// ============================================================

const incidentDetectionResultSchema = z.object({
  id: z.uuid(),
  modelName: z.string(),
  modelVersion: z.string(),

  isAnomaly: z.boolean(),
  anomalyScore: z.number().nullable(),

  features: z.record(z.string(), z.unknown()),

  windowStart: dateTimeSchema,
  windowEnd: dateTimeSchema,
  createdAt: dateTimeSchema,
});

// ============================================================
// Incident Schema
// ============================================================

const incidentBaseSchema = z.object({
  id: z.uuid(),

  targetId: z.uuid().nullable(),

  // Snapshot metadata.
  targetName: z.string().nullable(),
  targetAddress: z.string().nullable(),
  targetProbeType: probeTypeSchema.nullable(),

  title: z.string(),
  description: z.string().nullable(),
  incidentType: z.string(),

  severity: severitySchema,
  status: statusSchema,

  fingerprint: z.string(),

  firstSeenAt: dateTimeSchema,
  lastSeenAt: dateTimeSchema.nullable(),
  resolvedAt: dateTimeSchema.nullable(),

  detectionCount: z.number().int(),
  createdAt: dateTimeSchema,
});

// Item dalam daftar incident.
const incidentListItemSchema = incidentBaseSchema.extend({
  target: incidentTargetSchema.nullable(),

  _count: z.object({
    detectionResults: z.number().int(),
    incidentEvents: z.number().int(),
  }),
});

// Detail incident.
const incidentDetailSchema = incidentBaseSchema.extend({
  target: incidentTargetSchema.nullable(),

  detectionResults: z.array(incidentDetectionResultSchema),

  _count: z.object({
    detectionResults: z.number().int(),
    incidentEvents: z.number().int(),
  }),
});

// ============================================================
// Incident Event Schema
// ============================================================

const incidentActorSchema = z.object({
  id: z.uuid(),
  username: z.string(),
});

const incidentEventSchema = z.object({
  id: z.uuid(),
  incidentId: z.uuid(),

  actorId: z.uuid().nullable(),
  eventType: eventTypeSchema,

  oldStatus: statusSchema.nullable(),
  newStatus: statusSchema.nullable(),

  oldSeverity: severitySchema.nullable(),
  newSeverity: severitySchema.nullable(),

  note: z.string().nullable(),
  createdAt: dateTimeSchema,

  actor: incidentActorSchema.nullable(),
});

// ============================================================
// API Response Schemas
// ============================================================

const incidentListResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: z.object({
    items: z.array(incidentListItemSchema),
    pagination: paginationResponseSchema,
  }),
});

const incidentDetailResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: incidentDetailSchema,
});

const incidentEventsResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: z.object({
    items: z.array(incidentEventSchema),
    pagination: paginationResponseSchema,
  }),
});

const updateIncidentStatusResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: z.object({
    changed: z.boolean(),
    incident: incidentDetailSchema,
  }),
});

const createIncidentNoteResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: incidentEventSchema,
});

const incidentErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),

  errors: z.array(z.unknown()).optional(),
});

// ============================================================
// OpenAPI Registration
// ============================================================

export function registerIncidentOpenAPI(registry: OpenAPIRegistry) {
  // ----------------------------------------------------------
  // Register Reusable Schemas
  // ----------------------------------------------------------

  registry.register("IncidentTarget", incidentTargetSchema);

  registry.register("IncidentDetectionResult", incidentDetectionResultSchema);

  registry.register("IncidentListItem", incidentListItemSchema);

  registry.register("IncidentDetail", incidentDetailSchema);

  registry.register("IncidentEvent", incidentEventSchema);

  registry.register("IncidentPagination", paginationResponseSchema);

  registry.register("IncidentListResponse", incidentListResponseSchema);

  registry.register("IncidentDetailResponse", incidentDetailResponseSchema);

  registry.register("IncidentEventsResponse", incidentEventsResponseSchema);

  registry.register(
    "UpdateIncidentStatusResponse",
    updateIncidentStatusResponseSchema,
  );

  registry.register(
    "CreateIncidentNoteResponse",
    createIncidentNoteResponseSchema,
  );

  registry.register("IncidentErrorResponse", incidentErrorResponseSchema);

  // ==========================================================
  // GET /api/incidents
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/incidents",

    tags: ["Incidents"],

    operationId: "getIncidents",

    summary: "Get incidents",

    description: `
Mengambil daftar incident dengan dukungan pagination dan filtering.

Filter yang tersedia:
- search: pencarian judul, deskripsi, tipe incident, nama target, dan alamat target.
- status: status incident.
- severity: tingkat severity.
- targetId: ID monitoring target.
- from dan to: rentang firstSeenAt.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      query: incidentListQuerySchema,
    },

    responses: {
      200: {
        description: "Incident berhasil diambil.",
        content: {
          "application/json": {
            schema: incidentListResponseSchema,
          },
        },
      },

      400: {
        description: "Parameter query tidak valid.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // GET /api/incidents/{id}/events
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/incidents/{id}/events",

    tags: ["Incidents"],

    operationId: "getIncidentEvents",

    summary: "Get incident event history",

    description:
      "Mengambil timeline perubahan status, severity, dan catatan pengguna dari suatu incident.",

    security: [{ cookieAuth: [] }],

    request: {
      params: incidentParamsSchema,
      query: incidentEventsQuerySchema,
    },

    responses: {
      200: {
        description: "Timeline incident berhasil diambil.",
        content: {
          "application/json": {
            schema: incidentEventsResponseSchema,
          },
        },
      },

      400: {
        description: "Parameter request tidak valid.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Incident tidak ditemukan.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // GET /api/incidents/{id}
  // ==========================================================

  registry.registerPath({
    method: "get",
    path: "/api/incidents/{id}",

    tags: ["Incidents"],

    operationId: "getIncidentById",

    summary: "Get incident details",

    description: `
Mengambil detail incident berdasarkan ID.

Respons mencakup:
- Informasi incident.
- Identitas monitoring target.
- Snapshot target apabila target sudah dihapus.
- Sepuluh DetectionResult terbaru.
- Jumlah detection dan event.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      params: incidentParamsSchema,
    },

    responses: {
      200: {
        description: "Detail incident berhasil diambil.",
        content: {
          "application/json": {
            schema: incidentDetailResponseSchema,
          },
        },
      },

      400: {
        description: "ID incident tidak valid.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Incident tidak ditemukan.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // PATCH /api/incidents/{id}/status
  // ==========================================================

  registry.registerPath({
    method: "patch",
    path: "/api/incidents/{id}/status",

    tags: ["Incidents"],

    operationId: "updateIncidentStatus",

    summary: "Update incident status",

    description: `
Mengubah status incident.

Setiap perubahan status dicatat ke IncidentEvent beserta identitas
pengguna yang melakukan perubahan.

Status yang didukung:
- OPEN
- INVESTIGATING
- RESOLVED
- IGNORED

Transisi status dibatasi berdasarkan aturan business logic.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      params: incidentParamsSchema,

      body: {
        required: true,
        content: {
          "application/json": {
            schema: updateIncidentStatusSchema,
            example: {
              status: "INVESTIGATING",
              note: "Investigation started by administrator.",
            },
          },
        },
      },
    },

    responses: {
      200: {
        description: "Status incident berhasil diproses.",
        content: {
          "application/json": {
            schema: updateIncidentStatusResponseSchema,
          },
        },
      },

      400: {
        description: "Request tidak valid.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Incident tidak ditemukan.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      409: {
        description:
          "Transisi status tidak diizinkan atau status berubah secara bersamaan.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },
    },
  });

  // ==========================================================
  // POST /api/incidents/{id}/notes
  // ==========================================================

  registry.registerPath({
    method: "post",
    path: "/api/incidents/{id}/notes",

    tags: ["Incidents"],

    operationId: "addIncidentNote",

    summary: "Add incident note",

    description: `
Menambahkan catatan pada timeline incident.

Catatan disimpan sebagai IncidentEvent dengan eventType NOTE_ADDED
dan actorId berdasarkan pengguna yang sedang terautentikasi.
    `.trim(),

    security: [{ cookieAuth: [] }],

    request: {
      params: incidentParamsSchema,

      body: {
        required: true,
        content: {
          "application/json": {
            schema: createIncidentNoteSchema,
            example: {
              note: "Network connectivity has been checked.",
            },
          },
        },
      },
    },

    responses: {
      201: {
        description: "Catatan berhasil ditambahkan.",
        content: {
          "application/json": {
            schema: createIncidentNoteResponseSchema,
          },
        },
      },

      400: {
        description: "Catatan tidak valid.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      401: {
        description: "Pengguna belum terautentikasi.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      404: {
        description: "Incident tidak ditemukan.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },

      500: {
        description: "Terjadi kesalahan internal.",
        content: {
          "application/json": {
            schema: incidentErrorResponseSchema,
          },
        },
      },
    },
  });
}
