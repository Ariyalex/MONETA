import { AppError } from "../../shared/errors/app-error.js";

import type { PrometheusClient } from "../../infrastructure/prometheus/prometheus.client.js";

import type { MonitoringHistoryQuery } from "./monitoring.schema.js";
import {
  PrometheusMatrixSample,
  PrometheusVectorSample,
} from "../../infrastructure/prometheus/prometheus.type.js";
import { PrometheusClientError } from "../../infrastructure/prometheus/prometheus.error.js";
import {
  HISTORY_RANGE_CONFIG,
  MonitoringHistoryPoint,
  MonitoringStatus,
  MonitoringTarget,
  MonitoringTargetRepository,
} from "./monitoring.type.js";
import {
  getBooleanMetric,
  getSampleTimestamp,
  getSampleValue,
  mapMatrixSamples,
} from "./monitoring.utils.js";
import { isRecord } from "../../infrastructure/prometheus/prometheus.utils.js";

export class MonitoringService {
  constructor(
    private readonly prometheusClient: Pick<
      PrometheusClient,
      "query" | "queryRange"
    >,
    private readonly monitoringTargetRepository: MonitoringTargetRepository,
  ) {}

  // Memastikan target tersedia di PostgreSQL.
  private async getTarget(id: string): Promise<MonitoringTarget> {
    const target = await this.monitoringTargetRepository.findForMonitoring(id);

    if (!target) {
      throw new AppError(404, "Monitoring target not found");
    }

    return target;
  }

  // Membuat selector berdasarkan UUID target.
  private getTargetSelector(targetId: string): string {
    // JSON.stringify memastikan nilai label di-escape dengan benar.
    return `{target_id=${JSON.stringify(targetId)}}`;
  }

  // Menjalankan instant query dan mengambil satu sample pertama.
  private async queryInstantMetric(
    expression: string,
  ): Promise<PrometheusVectorSample | null> {
    const response =
      await this.prometheusClient.query<PrometheusVectorSample[]>(expression);

    if (response.data.resultType !== "vector") {
      throw new AppError(
        502,
        "Unexpected instant query response from Prometheus",
      );
    }

    return response.data.result.reduce<PrometheusVectorSample | null>(
      (latest, current) => {
        if (!latest || current.value[0] > latest.value[0]) {
          return current;
        }

        return latest;
      },
      null,
    );
  }

  // Menjalankan range query dan mengambil seluruh time series.
  //   private async queryRangeMetric(
  //     expression: string,
  //     start: Date,
  //     end: Date,
  //     step: string,
  //   ): Promise<MonitoringHistoryPoint[]> {
  //     const response = await this.prometheusClient.queryRange<
  //       PrometheusMatrixSample[]
  //     >(expression, {
  //       start,
  //       end,
  //       step,
  //     });

  //     if (response.data.resultType !== "matrix") {
  //       throw new AppError(
  //         502,
  //         "Unexpected range query response from Prometheus",
  //       );
  //     }

  //     return mapMatrixSamples(response.data.result);
  //   }

  private async queryRangeMetric(
    expression: string,
    start: Date,
    end: Date,
    step: string,
  ): Promise<MonitoringHistoryPoint[]> {
    const response = await this.prometheusClient.queryRange<
      PrometheusMatrixSample[]
    >(expression, {
      start,
      end,
      step,
    });

    if (response.data.resultType !== "matrix") {
      throw new AppError(
        502,
        `Unexpected range query response: ${response.data.resultType}`,
      );
    }

    const result: unknown = response.data.result;

    // Pastikan result berupa array.
    if (!Array.isArray(result)) {
      throw new PrometheusClientError(
        `Invalid range query result for expression: ${expression}`,
      );
    }

    // Pastikan setiap matrix sample memiliki values.
    for (const [index, sample] of result.entries()) {
      if (!isRecord(sample) || !Array.isArray(sample.values)) {
        const keys = isRecord(sample)
          ? Object.keys(sample).join(", ")
          : "not an object";

        throw new PrometheusClientError(
          `Invalid matrix sample. Expression: ${expression}, index: ${index}, keys: ${keys}`,
        );
      }
    }

    return mapMatrixSamples(result as PrometheusMatrixSample[]);
  }

  // Mengubah error komunikasi Prometheus menjadi HTTP error aplikasi.
  private handlePrometheusError(error: unknown): never {
    if (error instanceof PrometheusClientError) {
      throw new AppError(
        502,
        "Monitoring data service is temporarily unavailable",
      );
    }

    throw error;
  }

  // Mengambil kondisi monitoring terbaru.
  async getMetrics(targetId: string) {
    const target = await this.getTarget(targetId);

    const selector = this.getTargetSelector(target.id);

    const isHttpTarget =
      target.probeType === "HTTP" || target.probeType === "HTTPS";

    try {
      // Query seluruh metrik yang diperlukan secara paralel.
      const [
        probeSuccessSample,
        probeDurationSample,
        exporterUpSample,
        httpStatusSample,
      ] = await Promise.all([
        this.queryInstantMetric(`probe_success${selector}`),

        this.queryInstantMetric(`probe_duration_seconds${selector}`),

        this.queryInstantMetric(`up${selector}`),

        // Metrik HTTP status tidak berlaku untuk ICMP dan TCP.
        isHttpTarget
          ? this.queryInstantMetric(`probe_http_status_code${selector}`)
          : Promise.resolve(null),
      ]);

      const probeSuccess = getBooleanMetric(probeSuccessSample);
      const exporterUp = getBooleanMetric(exporterUpSample);

      // Tentukan status berdasarkan keadaan target dan hasil probe.
      let status: MonitoringStatus;

      if (!target.isActive) {
        status = "PAUSED";
      } else if (exporterUp === false) {
        status = "EXPORTER_ERROR";
      } else if (probeSuccess === null) {
        status = "NO_DATA";
      } else {
        status = probeSuccess ? "UP" : "DOWN";
      }

      const latencySeconds = getSampleValue(probeDurationSample);

      return {
        target: {
          id: target.id,
          name: target.name,
          address: target.address,
          probeType: target.probeType,
          isActive: target.isActive,
          intervalSeconds: target.intervalSeconds,
          timeoutSeconds: target.timeoutSeconds,
        },

        status,

        metrics: {
          probeSuccess,
          probeDurationSeconds: latencySeconds,
          latencyMs:
            latencySeconds !== null
              ? Number((latencySeconds * 1000).toFixed(2))
              : null,
          httpStatusCode: isHttpTarget
            ? getSampleValue(httpStatusSample)
            : null,
          exporterUp,
          lastProbeAt: getSampleTimestamp(probeSuccessSample),
        },
      };
    } catch (error) {
      this.handlePrometheusError(error);
    }
  }

  // Mengambil riwayat metrik dalam rentang waktu tertentu.
  async getHistory(targetId: string, query: MonitoringHistoryQuery) {
    const target = await this.getTarget(targetId);

    const rangeConfig = HISTORY_RANGE_CONFIG[query.range];

    const end = new Date();
    const start = new Date(end.getTime() - rangeConfig.durationMs);

    const selector = this.getTargetSelector(target.id);

    const isHttpTarget =
      target.probeType === "HTTP" || target.probeType === "HTTPS";

    try {
      // Mengambil seluruh rangkaian metrik secara paralel.
      const [probeSuccess, probeDuration, exporterUp, httpStatusCode] =
        await Promise.all([
          this.queryRangeMetric(
            `probe_success${selector}`,
            start,
            end,
            rangeConfig.step,
          ),

          this.queryRangeMetric(
            `probe_duration_seconds${selector}`,
            start,
            end,
            rangeConfig.step,
          ),

          this.queryRangeMetric(`up${selector}`, start, end, rangeConfig.step),

          // HTTP status hanya tersedia untuk probe HTTP dan HTTPS.
          isHttpTarget
            ? this.queryRangeMetric(
                `probe_http_status_code${selector}`,
                start,
                end,
                rangeConfig.step,
              )
            : Promise.resolve([]),
        ]);

      return {
        target: {
          id: target.id,
          name: target.name,
          address: target.address,
          probeType: target.probeType,
          isActive: target.isActive,
        },

        range: query.range,

        start: start.toISOString(),
        end: end.toISOString(),

        step: rangeConfig.step,

        series: {
          probeSuccess,
          probeDurationSeconds: probeDuration,
          httpStatusCode,
          exporterUp,
        },
      };
    } catch (error) {
      this.handlePrometheusError(error);
    }
  }
}
