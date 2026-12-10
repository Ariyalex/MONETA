import { PrometheusClient } from "../../infrastructure/prometheus/prometheus.client.js";
import { PrometheusClientError } from "../../infrastructure/prometheus/prometheus.error.js";
import { PrometheusVectorSample } from "../../infrastructure/prometheus/prometheus.type.js";
import { getBooleanMetric } from "../monitoring/monitoring.utils.js";
import { dashboardRepository } from "./dashboard.repository.js";

type DashboardRepository = typeof dashboardRepository;
type DashboardTarget = Awaited<
  ReturnType<DashboardRepository["findTargetsForStatus"]>
>[number];

interface MonitoringStatusSummary {
  up: number;
  down: number;
  unknown: number;
  prometheusAvailable: boolean;
}

export class DashboardService {
  constructor(
    private readonly prometheusClient: Pick<PrometheusClient, "query">,

    private readonly repository: DashboardRepository = dashboardRepository,
  ) {}

  private async queryVectorMetric(
    expression: string,
  ): Promise<PrometheusVectorSample[]> {
    const response =
      await this.prometheusClient.query<PrometheusVectorSample[]>(expression);

    if (response.data.resultType !== "vector") {
      throw new PrometheusClientError(
        `Unexpected instant query response: ${response.data.resultType}`,
      );
    }

    if (!Array.isArray(response.data.result)) {
      throw new PrometheusClientError(
        `Invalid instant query result for expression: ${expression}`,
      );
    }

    return response.data.result;
  }

  private mapMetricByTargetId(
    samples: PrometheusVectorSample[],
  ): Map<string, boolean | null> {
    const metricMap = new Map<string, boolean | null>();

    for (const sample of samples) {
      const targetId = sample.metric.target_id;

      if (!targetId) {
        continue;
      }

      metricMap.set(targetId, getBooleanMetric(sample));
    }
    return metricMap;
  }

  private async getMonitoringSummary(
    targets: DashboardTarget[],
  ): Promise<MonitoringStatusSummary> {
    const activeTargets = targets.filter((target) => target.isActive);

    if (activeTargets.length === 0) {
      return {
        up: 0,
        down: 0,
        unknown: 0,
        prometheusAvailable: true,
      };
    }

    try {
      const [probeSuccessSamples, exporterUpSample] = await Promise.all([
        this.queryVectorMetric('probe_success{target_id!=""}'),
        this.queryVectorMetric('up{target_id!=""}'),
      ]);

      const probeSuccessMap = this.mapMetricByTargetId(probeSuccessSamples);
      const exporterUpMap = this.mapMetricByTargetId(exporterUpSample);

      let up = 0;
      let down = 0;
      let unknown = 0;

      for (const target of activeTargets) {
        const probeSuccess = probeSuccessMap.get(target.id) ?? null;
        const exporterUp = exporterUpMap.get(target.id) ?? null;

        if (exporterUp === false) {
          unknown++;
          continue;
        }

        if (probeSuccess === null) {
          unknown++;
          continue;
        }

        if (probeSuccess === true) {
          up++;
          continue;
        }
        down++;
      }

      return {
        up,
        down,
        unknown,
        prometheusAvailable: true,
      };
    } catch (error) {
      if (error instanceof PrometheusClientError) {
        return {
          up: 0,
          down: 0,
          unknown: activeTargets.length,
          prometheusAvailable: false,
        };
      }

      throw error;
    }
  }

  async getSummary() {
    const generateAt = new Date();

    const since = new Date(generateAt.getTime() - 24 * 60 * 60 * 1000);

    const [targets, incidentSummary, detectionSummary] = await Promise.all([
      this.repository.findTargetsForStatus(),
      this.repository.getIncidentSummary(),
      this.repository.getDetectionSummary(since),
    ]);

    const monitoring = await this.getMonitoringSummary(targets);
    const active = targets.filter((target) => target.isActive).length;
    const inactive = targets.length - active;

    return {
      generateAt: generateAt.toISOString(),
      period: "24h",
      targets: {
        total: targets.length,
        active,
        inactive,
        up: monitoring.up,
        down: monitoring.down,
        unknown: monitoring.unknown,
        prometheusAvailable: monitoring.prometheusAvailable,
      },
      incidents: incidentSummary,
      detections: detectionSummary,
    };
  }
}
