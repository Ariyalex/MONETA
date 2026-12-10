import z from "zod";

export const incidentStatusSchema = z.enum([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "IGNORED",
]);

export const incidentSeveritySchema = z.enum([
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export const incidentParamsSchema = z.object({
  id: z.uuid(),
});

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

// get /api/incidents
export const incidentListQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(100).optional(),
    status: incidentStatusSchema.optional(),
    severity: incidentSeveritySchema.optional(),
    targetId: z.uuid().optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((query, ctx) => {
    // validasi rentang tanggal
    if (
      query.from &&
      query.to &&
      new Date(query.from).getTime() > new Date(query.to).getTime()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "End date must be greater than or equal to start date",
      });
    }
  });

//   get /api/incidents/:id/status
// query pagination untuk event timeline
export const incidentEventsQuerySchema = z.object({
  ...paginationSchema,
});

// patch /api/incident/:id/status
export const updateIncidentStatusSchema = z.object({
  status: incidentStatusSchema,
  note: z.string().trim().max(5000).optional(),
});

// post /api/incident/:id/notes
export const createIncidentNoteSchema = z.object({
  note: z.string().trim().min(1).max(5000),
});

// inferred types
export type IncidentStatusValue = z.infer<typeof incidentStatusSchema>;
export type IncidentSeverityValue = z.infer<typeof incidentSeveritySchema>;
export type IncidentListQuery = z.infer<typeof incidentListQuerySchema>;
export type IncidentEventsQuery = z.infer<typeof incidentEventsQuerySchema>;
export type UpdateIncidentStatusInput = z.infer<
  typeof updateIncidentStatusSchema
>;
export type CreateIncidentNoteInput = z.infer<typeof createIncidentNoteSchema>;
