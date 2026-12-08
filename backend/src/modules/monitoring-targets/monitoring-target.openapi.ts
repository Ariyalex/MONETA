import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import {
  createMonitoringTargetSchema,
  updateMonitoringTargetSchema,
  updateMonitoringTargetStatusSchema,
  monitoringTargetParamsSchema,
  listMonitoringTargetsQuerySchema,
  probeTypeSchema,
} from "./monitoring-target.schema.js";

// ==========================================
// REGISTER MONITORING TARGET OPENAPI
// ==========================================

// Seluruh dokumentasi module didaftarkan ke registry utama.
export function registerMonitoringTargetOpenAPI(registry: OpenAPIRegistry) {
  // ==========================================
  // RESPONSE SCHEMAS
  // ==========================================

  // Informasi pembuat target.
  const TargetCreatorSchema = registry.register(
    "MonitoringTargetCreator",
    z.object({
      id: z.string().uuid(),
      username: z.string(),
    }),
  );

  // Representasi lengkap monitoring target.
  // Mengikuti response Prisma Repository.
  const MonitoringTargetSchema = registry.register(
    "MonitoringTarget",
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      address: z.string(),
      description: z.string().nullable(),
      probeType: probeTypeSchema,
      intervalSeconds: z.number().int(),
      timeoutSeconds: z.number().int(),
      isActive: z.boolean(),
      createdBy: z.string().uuid(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),

      // Repository menyertakan informasi creator.
      creator: TargetCreatorSchema,
    }),
  );

  // Response untuk target tunggal.
  const TargetResponseSchema = registry.register(
    "MonitoringTargetResponse",
    z.object({
      success: z.literal(true),
      message: z.string(),
      data: z.object({
        target: MonitoringTargetSchema,
      }),
    }),
  );

  // Response untuk daftar target.
  const TargetListResponseSchema = registry.register(
    "MonitoringTargetListResponse",
    z.object({
      success: z.literal(true),
      message: z.string(),
      data: z.object({
        items: z.array(MonitoringTargetSchema),

        pagination: z.object({
          page: z.number().int(),
          limit: z.number().int(),
          totalItems: z.number().int(),
          totalPages: z.number().int(),
          hasNextPage: z.boolean(),
          hasPreviousPage: z.boolean(),
        }),
      }),
    }),
  );

  // Response khusus penghapusan target.
  const TargetDeleteResponseSchema = registry.register(
    "MonitoringTargetDeleteResponse",
    z.object({
      success: z.literal(true),
      message: z.string(),
      data: z.object({
        deletedTarget: z.object({
          id: z.string().uuid(),
          name: z.string(),
          address: z.string(),
          probeType: probeTypeSchema,
        }),
      }),
    }),
  );

  // Response error umum.
  const ErrorResponseSchema = registry.register(
    "MonitoringTargetErrorResponse",
    z.object({
      success: z.literal(false),
      message: z.string(),
    }),
  );

  // Response validation error dari middleware.
  const ValidationErrorResponseSchema = registry.register(
    "MonitoringTargetValidationErrorResponse",
    z.object({
      success: z.literal(false),
      message: z.string(),
      errors: z.array(
        z.object({
          field: z.string(),
          message: z.string(),
        }),
      ),
    }),
  );

  // ==========================================
  // SHARED DOCUMENTATION CONFIGURATION
  // ==========================================

  // Seluruh endpoint module memerlukan autentikasi.
  const security = [
    {
      cookieAuth: [],
    },
  ];

  // Response validation error.
  const validationErrorResponse = {
    description: "Request validation failed.",
    content: {
      "application/json": {
        schema: ValidationErrorResponseSchema,
      },
    },
  };

  // Response unauthorized.
  const unauthorizedResponse = {
    description: "Authentication required or token is invalid.",
    content: {
      "application/json": {
        schema: ErrorResponseSchema,
      },
    },
  };

  // Response not found.
  const notFoundResponse = {
    description: "Monitoring target not found.",
    content: {
      "application/json": {
        schema: ErrorResponseSchema,
      },
    },
  };

  // Response conflict.
  const conflictResponse = {
    description: "Request conflicts with existing data or business rules.",
    content: {
      "application/json": {
        schema: ErrorResponseSchema,
      },
    },
  };

  // Response internal server error.
  const internalErrorResponse = {
    description: "Internal server error.",
    content: {
      "application/json": {
        schema: ErrorResponseSchema,
      },
    },
  };

  // ==========================================
  // GET ALL MONITORING TARGETS
  // ==========================================

  registry.registerPath({
    method: "get",
    path: "/api/monitoring-targets",

    tags: ["Monitoring Targets"],

    summary: "Get monitoring targets",

    description:
      "Mengambil daftar monitoring target dengan pencarian, filter, dan pagination.",

    security,

    request: {
      // Menggunakan Zod schema yang sama dengan validation middleware.
      query: listMonitoringTargetsQuerySchema,
    },

    responses: {
      200: {
        description: "Monitoring targets retrieved successfully.",
        content: {
          "application/json": {
            schema: TargetListResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      500: internalErrorResponse,
    },
  });

  // ==========================================
  // CREATE MONITORING TARGET
  // ==========================================

  registry.registerPath({
    method: "post",
    path: "/api/monitoring-targets",

    tags: ["Monitoring Targets"],

    summary: "Create monitoring target",

    description: `
Mendaftarkan target baru untuk dimonitor oleh MONETA.

Target harus memiliki address yang valid dan dapat dijangkau
melalui alamat IP publik.

createdBy diambil dari identitas administrator yang terautentikasi.
    `,

    security,

    request: {
      body: {
        required: true,
        description: "Monitoring target configuration.",
        content: {
          "application/json": {
            schema: createMonitoringTargetSchema,
          },
        },
      },
    },

    responses: {
      201: {
        description: "Monitoring target created successfully.",
        content: {
          "application/json": {
            schema: TargetResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      409: conflictResponse,

      500: internalErrorResponse,
    },
  });

  // ==========================================
  // GET MONITORING TARGET BY ID
  // ==========================================

  registry.registerPath({
    method: "get",
    path: "/api/monitoring-targets/{id}",

    tags: ["Monitoring Targets"],

    summary: "Get monitoring target detail",

    description: "Mengambil detail monitoring target berdasarkan UUID.",

    security,

    request: {
      params: monitoringTargetParamsSchema,
    },

    responses: {
      200: {
        description: "Monitoring target retrieved successfully.",
        content: {
          "application/json": {
            schema: TargetResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      404: notFoundResponse,

      500: internalErrorResponse,
    },
  });

  // ==========================================
  // UPDATE MONITORING TARGET
  // ==========================================

  registry.registerPath({
    method: "patch",
    path: "/api/monitoring-targets/{id}",

    tags: ["Monitoring Targets"],

    summary: "Update monitoring target",

    description: `
Memperbarui konfigurasi monitoring target.

Hanya field yang dikirim dalam request body yang akan diperbarui.
Kombinasi address dan probe type akan divalidasi kembali.
    `,

    security,

    request: {
      params: monitoringTargetParamsSchema,

      body: {
        required: true,
        description: "Fields to update.",
        content: {
          "application/json": {
            schema: updateMonitoringTargetSchema,
          },
        },
      },
    },

    responses: {
      200: {
        description: "Monitoring target updated successfully.",
        content: {
          "application/json": {
            schema: TargetResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      404: notFoundResponse,

      409: conflictResponse,

      500: internalErrorResponse,
    },
  });

  // ==========================================
  // UPDATE MONITORING TARGET STATUS
  // ==========================================

  registry.registerPath({
    method: "patch",
    path: "/api/monitoring-targets/{id}/status",

    tags: ["Monitoring Targets"],

    summary: "Update monitoring target status",

    description: `
Mengaktifkan atau menonaktifkan monitoring target.

Target yang dinonaktifkan tetap disimpan dalam database
dan dapat diaktifkan kembali.
    `,

    security,

    request: {
      params: monitoringTargetParamsSchema,

      body: {
        required: true,
        description: "Monitoring target status.",
        content: {
          "application/json": {
            schema: updateMonitoringTargetStatusSchema,
          },
        },
      },
    },

    responses: {
      200: {
        description: "Monitoring target status updated successfully.",
        content: {
          "application/json": {
            schema: TargetResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      404: notFoundResponse,

      409: conflictResponse,

      500: internalErrorResponse,
    },
  });

  // ==========================================
  // DELETE MONITORING TARGET
  // ==========================================

  registry.registerPath({
    method: "delete",
    path: "/api/monitoring-targets/{id}",

    tags: ["Monitoring Targets"],

    summary: "Delete monitoring target",

    description: `
Menghapus monitoring target secara permanen.

Riwayat detection results dan incidents tetap dipertahankan
menggunakan snapshot data historis.
    `,

    security,

    request: {
      params: monitoringTargetParamsSchema,
    },

    responses: {
      200: {
        description: "Monitoring target deleted successfully.",
        content: {
          "application/json": {
            schema: TargetDeleteResponseSchema,
          },
        },
      },

      400: validationErrorResponse,

      401: unauthorizedResponse,

      404: notFoundResponse,

      409: conflictResponse,

      500: internalErrorResponse,
    },
  });
}
