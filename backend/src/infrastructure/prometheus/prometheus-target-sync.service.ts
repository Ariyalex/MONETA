import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export type TargetProbeType = "ICMP" | "HTTP" | "HTTPS" | "TCP";

export interface ActiveMonitoringTarget {
  id: string;
  name: string;
  address: string;
  probeType: TargetProbeType;
  intervalSeconds: number;
  timeoutSeconds: number;
}

interface PrometheusTargetGroup {
  targets: string[];
  labels: Record<string, string>;
}

// fungsi untuk mengambil target aktif dari repositoru
type FindActiveTargets = () => Promise<ActiveMonitoringTarget[]>;

export class PrometheusTargetSyncService {
  private readonly targetDir: string;

  //   menyimpan antrean agar dua proses sinkronisasi tidak saling menimpa
  private syncQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly findActiveTargets: FindActiveTargets,
    targetsDir: string,
  ) {
    this.targetDir = targetsDir;
  }

  async sync(): Promise<void> {
    const currentSync = this.syncQueue.then(() => this.performSync());

    this.syncQueue = currentSync.catch(() => undefined);
    return currentSync;
  }

  // Mengambil data database dan membentuk ketiga file target.
  private async performSync(): Promise<void> {
    const activeTargets = await this.findActiveTargets();

    const groupedTargets: Record<
      "http" | "icmp" | "tcp",
      PrometheusTargetGroup[]
    > = {
      http: [],
      icmp: [],
      tcp: [],
    };

    for (const target of activeTargets) {
      const group = this.toPrometheusTargetGroup(target);

      if (target.probeType === "HTTP" || target.probeType === "HTTPS") {
        groupedTargets.http.push(group);
      } else if (target.probeType === "ICMP") {
        groupedTargets.icmp.push(group);
      } else if (target.probeType === "TCP") {
        groupedTargets.tcp.push(group);
      }
    }

    // pastikan direktori target tersedia
    await mkdir(this.targetDir, { recursive: true });

    await this.writeJsonFile("http.json", groupedTargets.http);
    await this.writeJsonFile("icmp.json", groupedTargets.icmp);
    await this.writeJsonFile("tcp.json", groupedTargets.tcp);
  }

  private toPrometheusTargetGroup(
    target: ActiveMonitoringTarget,
  ): PrometheusTargetGroup {
    // tambah 1 detik untuk memberikan exporter waktu mengembalikan hasil
    const scrapeTimeoutSeconds = target.timeoutSeconds + 1;
    return {
      targets: [target.address],
      labels: {
        target_id: target.id,
        name: target.name,
        __scrape_interval__: `${target.intervalSeconds}s`,
        __scrape_timeout__: `${scrapeTimeoutSeconds}s`,
      },
    };
  }

  private async writeJsonFile(
    fileName: string,
    data: PrometheusTargetGroup[],
  ): Promise<void> {
    const filePath = path.join(this.targetDir, fileName);

    const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;

    try {
      const content = `${JSON.stringify(data, null, 2)}\n`;
      await writeFile(tempPath, content, {
        encoding: "utf-8",
        mode: 0o644,
      });

      await rename(tempPath, filePath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);

      throw new Error(
        `Failed to synchronize Prometheus target file: ${fileName}`,
        { cause: error },
      );
    }
  }
}
