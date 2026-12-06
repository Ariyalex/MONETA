import { isIP } from "node:net";
import z, { number } from "zod";

export const probeTypeSchema = z.enum(["ICMP", "HTTP", "HTTPS", "TCP"]);

// hostname validation helper
function isValidHostnameOrIp(value: string): boolean {
  const hostname = value.endsWith(".") ? value.slice(0, -1) : value;

  if (isIP(hostname) !== 0) {
    return true;
  }

  if (!hostname || hostname.length > 253) {
    return false;
  }

  if (/^[0-9.]+$/.test(hostname)) {
    return false;
  }

  const labels = hostname.split(".");

  return labels.every((label) => {
    return (
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label)
    );
  });
}

export function isValidTargetAddress(
  address: string,
  probeType: z.infer<typeof probeTypeSchema>,
): boolean {
  switch (probeType) {
    case "ICMP":
      return isValidHostnameOrIp(address);

    case "HTTP":
    case "HTTPS": {
      try {
        const url = new URL(address);
        const expectedProtocol = probeType === "HTTP" ? "http:" : "https:";
        const hostname = url.hostname.replace(/^\[|\]$/g, "");
        return (
          url.protocol === expectedProtocol &&
          isValidHostnameOrIp(hostname) &&
          !url.username &&
          !url.password &&
          !url.hash
        );
      } catch {
        return false;
      }
    }

    case "TCP": {
      try {
        const url = new URL(`tcp://${address}`);

        const hostname = url.hostname.replace(/^\[|\]$/g, "");
        const port = Number(url.port);

        return (
          isValidHostnameOrIp(hostname) &&
          url.port !== "" &&
          Number.isInteger(port) &&
          port >= 1 &&
          port <= 65535 &&
          !url.username &&
          !url.password &&
          url.pathname === "/" &&
          !url.search &&
          !url.hash
        );
      } catch {
        return false;
      }
    }
  }
}

const monitoringTargetFields = {
  name: z
    .string()
    .trim()
    .min(1, "Target name is required")
    .max(100, "Target name must no exceed 100 characters"),
  address: z
    .string()
    .trim()
    .min(1, "Target address is required")
    .max(255, "Target name must no exceed 255 characters"),
  description: z
    .string()
    .trim()
    .max(500, "Target name must no exceed 100 characters"),
  probeType: probeTypeSchema,
  intervalSeconds: z
    .number()
    .int()
    .min(15, "Minimum monitoring interval is 15 seconds")
    .max(300, "Maximum monitoring interval is 300 seconds"),
  timeoutSeconds: z
    .number()
    .int()
    .min(1, "Minimum timeout is 1 seconds")
    .max(10, "Maximum timeout is 10 seconds"),
};

export const createMonitoringTargetSchema = z
  .object({
    ...monitoringTargetFields,
    description: monitoringTargetFields.description.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.timeoutSeconds >= data.intervalSeconds) {
      ctx.addIssue({
        code: "custom",
        path: ["timeoutSeconds"],
        message: "TImeout must be smaller than monitoring interval",
      });
    }
    if (!isValidTargetAddress(data.address, data.probeType)) {
      ctx.addIssue({
        code: "custom",
        path: ["address"],
        message: `Invalid address format for ${data.probeType} probe`,
      });
    }
  });

export const updateMonitoringTargetSchema = z
  .object(monitoringTargetFields)
  .partial()
  .strict()
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be provided",
      });
    }

    if (
      data.timeoutSeconds !== undefined &&
      data.intervalSeconds !== undefined &&
      data.timeoutSeconds >= data.intervalSeconds
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["timeoutSeconds"],
        message: "Timeout must be smaller than monitoring interval",
      });
    }

    if (
      data.address !== undefined &&
      data.probeType !== undefined &&
      !isValidTargetAddress(data.address, data.probeType)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["address"],
        message: `Invalid address format for ${data.probeType} probe`,
      });
    }
  });

export const updateMonitoringTargetStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const monitoringTargetParamsSchema = z
  .object({
    id: z.uuid("Invalid monitoring target ID"),
  })
  .strict();

export const listMonitoringTargetsQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(100).optional(),
    probeType: probeTypeSchema.optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type CreateMonitoringTargetInput = z.infer<
  typeof createMonitoringTargetSchema
>;
export type UpdateMonitoringTargetInput = z.infer<
  typeof updateMonitoringTargetSchema
>;
export type UpdateMonitoringTargetStatusInput = z.infer<
  typeof updateMonitoringTargetStatusSchema
>;
export type MonitoringTargetParams = z.infer<
  typeof monitoringTargetParamsSchema
>;
export type ListMonitoringTargetQuery = z.infer<
  typeof listMonitoringTargetsQuerySchema
>;

export type ProbeType = z.infer<typeof probeTypeSchema>;
