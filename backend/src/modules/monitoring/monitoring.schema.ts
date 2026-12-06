import z from "zod";

// rentang waktu yang didukung untuk grafik monitoring
export const monitoringHistoryRangeSchema = z.enum(["1h", "6h", "24h", "7d"]);

export const monitoringHistoryQuerySchema = z.object({
  range: monitoringHistoryRangeSchema.default("24h"),
});

export type MonitoringHistoryQuery = z.infer<
  typeof monitoringHistoryQuerySchema
>;
