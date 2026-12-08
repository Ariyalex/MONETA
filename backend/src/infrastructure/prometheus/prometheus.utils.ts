import { PrometheusClientError } from "./prometheus.error.js";
import {
  PrometheusVectorSample,
  prometheusTimestamp,
} from "./prometheus.type.js";

// Memastikan data response merupakan object.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Mengambil nilai numerik dari hasil instant query Prometheus.
// Jika data tidak tersedia atau tidak valid, kembalikan undefined.
export function getSampleValue(
  sample: PrometheusVectorSample | undefined,
): number | undefined {
  const rawValue = sample?.value?.[1];

  if (typeof rawValue !== "string") {
    return undefined;
  }

  const value = Number(rawValue);

  // Metrik NaN dan Infinity tidak dianggap sebagai nilai numerik valid.
  if (!Number.isFinite(value)) {
    return undefined;
  }

  return value;
}

// Mengubah nilai metrik 0/1 menjadi boolean.
// Data yang tidak tersedia menghasilkan null.
export function getBooleanMetric(
  sample: PrometheusVectorSample | undefined,
): boolean | null {
  const value = getSampleValue(sample);

  if (value === undefined) {
    return null;
  }

  return value === 1;
}

// Memformat timestamp menjadi Unix timestamp dalam detik.
export function formatTimestamp(value: prometheusTimestamp): string {
  if (value instanceof Date) {
    const timestamp = value.getTime();

    if (!Number.isFinite(timestamp)) {
      throw new PrometheusClientError("Invalid timestamp");
    }

    return String(timestamp / 1000);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new PrometheusClientError("Invalid timestamp");
    }

    return String(value);
  }

  const timestamp = value.trim();

  if (!timestamp) {
    throw new PrometheusClientError("Timestamp cannot be empty");
  }

  return timestamp;
}

// Mengubah timestamp menjadi angka yang dapat dibandingkan.
export function toComparableTimestamp(
  value: prometheusTimestamp,
): number | undefined {
  if (value instanceof Date) {
    const timestamp = value.getTime();

    return Number.isFinite(timestamp) ? timestamp / 1000 : undefined;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  const numericTimestamp = Number(value);

  if (value.trim() !== "" && Number.isFinite(numericTimestamp)) {
    return numericTimestamp;
  }

  const parsedTimestamp = Date.parse(value);

  return Number.isFinite(parsedTimestamp) ? parsedTimestamp / 1000 : undefined;
}
