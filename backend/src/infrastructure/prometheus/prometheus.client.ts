import { PrometheusClientError } from "./prometheus.error.js";
import {
  PrometheusApiResult,
  PrometheusMatrixSample,
  PrometheusQueryData,
  PrometheusRangeQueryOptions,
  prometheusTimestamp,
  PrometheusVectorSample,
} from "./prometheus.type.js";
import {
  formatTimestamp,
  isRecord,
  toComparableTimestamp,
} from "./prometheus.utils.js";

export class PrometheusClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly timeoutMs: number,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("Prometheus timeout must be a positive number");
    }
  }

  //   menangani komunikasi http dan validasi response Prometheus
  private async request<TData>(
    endpoint: string,
    params: URLSearchParams,
  ): Promise<PrometheusApiResult<TData>> {
    const url = new URL(`${this.baseUrl}${endpoint}`);

    url.search = params.toString();
    let response: Response;

    try {
      response = await this.fetcher(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new PrometheusClientError("Prometheus request timed out", {
          cause: error,
        });
      }

      throw new PrometheusClientError("Unable to connect to Prometheus", {
        cause: error,
      });
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch (error) {
      throw new PrometheusClientError(
        "Prometheus returned an invalid JSON response",
        { cause: error },
      );
    }

    if (!isRecord(payload)) {
      throw new PrometheusClientError(
        "Invalid response structure from Prometheus",
      );
    }

    if (!response.ok || payload.status !== "success") {
      const errorMessage =
        typeof payload.error === "string"
          ? payload.error
          : "Unknown Prometheus API error";

      throw new PrometheusClientError(
        `Prometheus API request failed: ${errorMessage} (HTTP ${response.status})`,
      );
    }

    if (!("data" in payload)) {
      throw new PrometheusClientError(
        "Prometheus response does not contain data",
      );
    }

    return {
      data: payload.data as TData,
      warnings: Array.isArray(payload.warnings)
        ? payload.warnings.filter(
            (item): item is string => typeof item === "string",
          )
        : undefined,
      infos: Array.isArray(payload.infos)
        ? payload.infos.filter(
            (item): item is string => typeof item === "string",
          )
        : undefined,
    };
  }

  //   mengambil nilai metrik pada satu waktu tertentu
  async query<TResult = PrometheusVectorSample[]>(
    query: string,
    time?: prometheusTimestamp,
  ): Promise<PrometheusApiResult<PrometheusQueryData<TResult>>> {
    if (!query.trim()) {
      throw new PrometheusClientError("Prometheus query cannot be empty");
    }

    const params = new URLSearchParams({
      query,
    });

    if (time !== undefined) {
      params.set("time", formatTimestamp(time));
    }

    return this.request<PrometheusQueryData<TResult>>("/api/v1/query", params);
  }

  async queryRange<TResult = PrometheusMatrixSample[]>(
    query: string,
    options: PrometheusRangeQueryOptions,
  ): Promise<PrometheusApiResult<PrometheusQueryData<TResult>>> {
    if (!query.trim()) {
      throw new PrometheusClientError("Prometheus query cannot be empty");
    }

    if (!options.step.trim()) {
      throw new PrometheusClientError("Prometheus query step cannot be empty");
    }

    const start = toComparableTimestamp(options.start);
    const end = toComparableTimestamp(options.end);

    if (start !== undefined && end !== undefined && start > end) {
      throw new PrometheusClientError(
        "Start timestamp must not be greater than end timestamp",
      );
    }

    const params = new URLSearchParams({
      query,
      start: formatTimestamp(options.start),
      end: formatTimestamp(options.end),
      step: options.step,
    });

    return this.request<PrometheusQueryData<TResult>>(
      "/api/v1/query_range",
      params,
    );
  }
}
