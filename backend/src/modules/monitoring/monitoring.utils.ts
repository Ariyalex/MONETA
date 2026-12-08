import { PrometheusClientError } from "../../infrastructure/prometheus/prometheus.error.js";
import {
  PrometheusMatrixSample,
  PrometheusVectorSample,
} from "../../infrastructure/prometheus/prometheus.type.js";
import { MonitoringHistoryPoint } from "./monitoring.type.js";

// Mengubah nilai string dari Prometheus menjadi number.
export function parseMetricValue(value: string): number | null {
  const parsedValue = Number(value);

  return Number.isFinite(parsedValue) ? parsedValue : null;
}

// Mengambil nilai dari sample instant query.
export function getSampleValue(
  sample: PrometheusVectorSample | null,
): number | null {
  if (!sample) {
    return null;
  }

  return parseMetricValue(sample.value[1]);
}

// Mengubah sample instant query menjadi boolean.
export function getBooleanMetric(
  sample: PrometheusVectorSample | null,
): boolean | null {
  const value = getSampleValue(sample);

  if (value === null) {
    return null;
  }

  return value === 1;
}

// Mengambil timestamp dari sample instant query.
export function getSampleTimestamp(
  sample: PrometheusVectorSample | null,
): string | null {
  if (!sample) {
    return null;
  }

  return new Date(sample.value[0] * 1000).toISOString();
}

// Mengubah hasil matrix query menjadi kumpulan titik grafik.
export function mapMatrixSamples(
  samples: PrometheusMatrixSample[],
): MonitoringHistoryPoint[] {
  return samples.flatMap((sample) => {
    // Pastikan setiap matrix sample memiliki array values.
    if (!Array.isArray(sample.values)) {
      throw new PrometheusClientError(
        "Invalid Prometheus matrix sample: expected values to be an array",
      );
    }

    // Ubah setiap pasangan timestamp dan value menjadi titik grafik.
    return sample.values.map(([timestamp, rawValue]) => {
      // Timestamp Prometheus menggunakan Unix timestamp dalam detik.
      if (!Number.isFinite(timestamp)) {
        throw new PrometheusClientError(
          "Invalid timestamp in Prometheus matrix sample",
        );
      }

      return {
        // Konversi Unix timestamp menjadi ISO 8601.
        timestamp: new Date(timestamp * 1000).toISOString(),

        // Konversi nilai metrik menjadi number atau null.
        value: parseMetricValue(rawValue),
      };
    });
  });
}
