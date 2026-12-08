type MonitoringProbeType = "ICMP" | "HTTP" | "HTTPS" | "TCP";

// Metadata target yang dibutuhkan untuk proses monitoring.
export interface MonitoringTarget {
  id: string;
  name: string;
  address: string;
  probeType: MonitoringProbeType;
  intervalSeconds: number;
  timeoutSeconds: number;
  isActive: boolean;
}

// Kontrak repository agar service tidak bergantung pada implementasi Prisma.
export interface MonitoringTargetRepository {
  findForMonitoring(id: string): Promise<MonitoringTarget | null>;
}

// Struktur satu titik data untuk grafik.
export interface MonitoringHistoryPoint {
  timestamp: string;
  value: number | null;
}

// Status monitoring target.
export type MonitoringStatus =
  "UP" | "DOWN" | "EXPORTER_ERROR" | "NO_DATA" | "PAUSED";

// Konfigurasi rentang waktu dan resolusi query.
export const HISTORY_RANGE_CONFIG = {
  "1h": {
    durationMs: 60 * 60 * 1000,
    step: "15s",
  },
  "6h": {
    durationMs: 6 * 60 * 60 * 1000,
    step: "1m",
  },
  "24h": {
    durationMs: 24 * 60 * 60 * 1000,
    step: "5m",
  },
  "7d": {
    durationMs: 7 * 24 * 60 * 60 * 1000,
    step: "15m",
  },
} as const;
