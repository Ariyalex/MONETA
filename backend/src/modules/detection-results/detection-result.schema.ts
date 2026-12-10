import z from "zod";

export const detectionResultParamsSchema = z.object({
  id: z.uuid(),
});

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const detectionResultListQuerySchema = z
  .object({
    ...paginationSchema,
    targetId: z.uuid().optional(),
    incidentId: z.uuid().optional(),
    isAnomaly: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    modelName: z.string().trim().min(1).max(100).optional(),
    runId: z.uuid().optional(),
    search: z.string().trim().max(100).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((query, ctx) => {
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

export type DetectionResultListQuery = z.infer<
  typeof detectionResultListQuerySchema
>;
