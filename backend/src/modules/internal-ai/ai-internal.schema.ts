import z from "zod";

const severitySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

const isoDateTimeSchema = z.iso.datetime({
  offset: true,
});

const detectionResultInputSchema = z
  .object({
    targetId: z.uuid(),
    isAnomaly: z.boolean(),
    anomalyScore: z.number().min(0).max(1).nullable().optional(),
    severity: severitySchema.optional(),
    incidentType: z.string().trim().min(1).max(250).optional(),
    title: z.string().trim().min(1).max(100).optional(),
    description: z.string().max(5000).optional(),
    features: z.record(z.string(), z.unknown()).default({}),
    reasonCodes: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  })
  .superRefine((result, ctx) => {
    if (result.isAnomaly && !result.severity) {
      ctx.addIssue({
        code: "custom",
        path: ["severity"],
        message: "Severity is required when anomaly is detected",
      });
    }

    if (result.isAnomaly && !result.incidentType) {
      ctx.addIssue({
        code: "custom",
        path: ["incidentType"],
        message: "Incident type is required when an anomaly is detected",
      });
    }

    if (result.isAnomaly && result.anomalyScore == null) {
      ctx.addIssue({
        code: "custom",
        path: ["incidentScore"],
        message: "Anomaly score is required when an anomaly is detected",
      });
    }
  });

//   kontrak satu batch inference
export const aiDetectionBatchSchema = z
  .object({
    runId: z.uuid(),
    modelName: z.string().trim().min(1).max(100),
    modelVersion: z.string().trim().min(1).max(50),
    evaluatedAt: isoDateTimeSchema,
    window: z.object({
      start: isoDateTimeSchema,
      end: isoDateTimeSchema,
    }),
    results: z.array(detectionResultInputSchema).min(1).max(15),
  })
  .superRefine((batch, ctx) => {
    if (
      new Date(batch.window.start).getTime() >=
      new Date(batch.window.end).getTime()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["window"],
        message: "Window start must be earlier than window end",
      });
    }

    const targetIds = batch.results.map((result) => result.targetId);

    if (new Set(targetIds).size !== targetIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["results"],
        message: "Duplicate targetId ini the same inference run",
      });
    }
  });

export type AiDetectionBatch = z.infer<typeof aiDetectionBatchSchema>;
