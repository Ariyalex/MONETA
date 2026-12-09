import { z } from "zod";
import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";

// Schema enum yang sesuai dengan Prisma.
const IncidentStatusSchema = z.enum([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "IGNORED",
]);

const SeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

const ProbeTypeSchema = z.enum(["ICMP", "HTTP", "HTTPS", "TCP"]);

const DateTimeSchema = z.string().datetime();

// Schema ringkasan monitoring targets.
const DashboardTargetSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  inactive: z.number().int().nonnegative(),
  up: z.number().int().nonnegative(),
  down: z.number().int().nonnegative(),
  unknown: z.number().int().nonnegative(),
  prometheusAvailable: z.boolean(),
});

// Schema incident terbaru.
const DashboardRecentIncidentSchema = z.object({
  id: z.string().uuid(),
  targetId: z.string().uuid().nullable(),
  targetName: z.string().nullable(),
  targetAddress: z.string().nullable(),
  title: z.string(),
  incidentType: z.string(),
  severity: SeveritySchema,
  status: IncidentStatusSchema,
  firstSeenAt: DateTimeSchema,
  lastSeenAt: DateTimeSchema.nullable(),
});

// Schema ringkasan incident.
const DashboardIncidentSummarySchema = z.object({
  total: z.number().int().nonnegative(),

  byStatus: z.object({
    OPEN: z.number().int().nonnegative(),
    INVESTIGATING: z.number().int().nonnegative(),
    RESOLVED: z.number().int().nonnegative(),
    IGNORED: z.number().int().nonnegative(),
  }),

  bySeverity: z.object({
    LOW: z.number().int().nonnegative(),
    MEDIUM: z.number().int().nonnegative(),
    HIGH: z.number().int().nonnegative(),
    CRITICAL: z.number().int().nonnegative(),
  }),

  recent: z.array(DashboardRecentIncidentSchema),
});

// Schema detection terbaru.
const DashboardRecentDetectionSchema = z.object({
  id: z.string().uuid(),
  targetId: z.string().uuid().nullable(),
  targetName: z.string().nullable(),
  targetAddress: z.string().nullable(),
  targetProbeType: ProbeTypeSchema.nullable(),
  incidentId: z.string().uuid().nullable(),
  modelName: z.string(),
  modelVersion: z.string(),
  isAnomaly: z.boolean(),
  anomalyScore: z.number().nullable(),
  windowStart: DateTimeSchema,
  windowEnd: DateTimeSchema,
  createdAt: DateTimeSchema,
});

// Schema ringkasan detection.
const DashboardDetectionSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  anomalies: z.number().int().nonnegative(),
  normal: z.number().int().nonnegative(),
  recent: z.array(DashboardRecentDetectionSchema),
});

// Schema response utama Dashboard.
const DashboardSummaryResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),

  data: z.object({
    generatedAt: DateTimeSchema,
    period: z.literal("24h"),

    targets: DashboardTargetSummarySchema,

    incidents: DashboardIncidentSummarySchema,

    detections: DashboardDetectionSummarySchema,
  }),
});

// Registrasi dokumentasi endpoint Dashboard.
export function registerDashboardOpenAPI(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: "get",
    path: "/api/dashboard/summary",
    tags: ["Dashboard"],
    summary: "Get dashboard summary",
    description:
      "Retrieve aggregated monitoring, incident, and detection statistics.",

    responses: {
      200: {
        description: "Dashboard summary retrieved successfully.",
        content: {
          "application/json": {
            schema: DashboardSummaryResponseSchema,
          },
        },
      },

      401: {
        description: "Authentication required.",
      },

      500: {
        description: "Internal server error.",
      },
    },
  });
}
