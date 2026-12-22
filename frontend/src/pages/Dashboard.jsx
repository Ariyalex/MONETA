import { useState } from "react";
import { ArrowUpRight, Brain, Plus, Warning } from "@phosphor-icons/react";
import NetworkChart from "../components/NetworkChart";

const RANGES = ["15m", "1h", "6h", "24h"];

function Dashboard({
  summary,
  targets = [],
  incidents = [],
  anomalies = [],
  prometheusConnected = false,
  apiCapabilities = {},
  onAddTarget,
  onViewTargets,
  onViewIncidents,
  onViewAnomalies,
}) {
  const [chartRange, setChartRange] = useState("1h");

  const activeIncidents = incidents.filter(
    (incident) => incident.status !== "Resolved" && incident.status !== "Ignored",
  );
  const recentAnomalies = anomalies.slice(0, 4);

  const upFromTargets = targets.filter((t) => t.probeSuccess === true).length;
  const downFromTargets = targets.filter((t) => t.probeSuccess === false).length;
  const totalTargets = summary?.targets.total ?? targets.length;
  const upTargets = summary?.targets.up ?? upFromTargets;
  const activeCount = summary?.targets.active ?? targets.filter((t) => t.isActive).length;
  const isPromReady = summary?.targets.prometheusAvailable ?? prometheusConnected;

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>Overview</h1>
          <p>Ringkasan ketersediaan jaringan, insiden aktif, dan deteksi anomali.</p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={onAddTarget}
          disabled={apiCapabilities.targets === false}
          title={apiCapabilities.targets === false ? "Endpoint CRUD target belum aktif di backend" : undefined}
        >
          <Plus size={15} weight="bold" />
          Tambah Target
        </button>
      </div>

      <section className="summary-strip" aria-label="Ringkasan metrik">
        <div className="summary-cell">
          <span>Target Terpantau</span>
          <strong>{totalTargets}</strong>
          <small>{activeCount} aktif · {isPromReady ? "Prometheus terhubung" : "Prometheus offline"}</small>
        </div>

        <div className="summary-cell">
          <span>Status Probe UP</span>
          <strong className={downFromTargets > 0 ? "text-warn" : "text-nominal"}>{upTargets}</strong>
          <small>{downFromTargets} target gagal probe</small>
        </div>

        <div className="summary-cell">
          <span>Insiden Aktif</span>
          <strong>
            {apiCapabilities.incidents === false
              ? "—"
              : (summary?.incidents.byStatus.OPEN ?? 0) + (summary?.incidents.byStatus.INVESTIGATING ?? activeIncidents.length)}
          </strong>
          <small>
            {apiCapabilities.incidents === false
              ? "API insiden belum aktif"
              : `${summary?.incidents.total ?? incidents.length} total tercatat`}
          </small>
        </div>

        <div className="summary-cell">
          <span>Anomali AI (24j)</span>
          <strong>
            {apiCapabilities.anomalies === false
              ? "—"
              : summary?.detections.anomalies ?? anomalies.length}
          </strong>
          <small>
            {apiCapabilities.anomalies === false
              ? "API deteksi belum aktif"
              : `${summary?.detections.normal ?? 0} pemeriksaan normal`}
          </small>
        </div>
      </section>

      <div className="overview-grid">
        <section className="panel-surface overview-chart-panel">
          <div className="panel-header">
            <div>
              <h2>Latensi Seluruh Target</h2>
              <p>Perbandingan waktu respons probe langsung dari Prometheus.</p>
            </div>
            <div className="chart-toolbar">
              <div className="segmented-control">
                {RANGES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={chartRange === item ? "active" : ""}
                    onClick={() => setChartRange(item)}
                  >
                    {item.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <NetworkChart targets={targets} range={chartRange} compareMode compact />

          <div className="panel-footer">
            <button type="button" className="text-link-button" onClick={onViewTargets}>
              Buka analitik Network Targets <ArrowUpRight size={14} weight="regular" />
            </button>
          </div>
        </section>

        <div className="overview-side-stack">
          <section className="panel-surface">
            <div className="panel-header">
              <div>
                <h2>Insiden Aktif</h2>
                <p>Gangguan jaringan yang menunggu penanganan.</p>
              </div>
              <span className="count-chip">{activeIncidents.length}</span>
            </div>

            <div className="compact-list">
              {activeIncidents.slice(0, 4).map((incident) => (
                <div className="compact-row" key={incident.id}>
                  <div className="compact-row-icon warn">
                    <Warning size={15} weight="regular" />
                  </div>
                  <div className="compact-row-body">
                    <div className="compact-row-top">
                      <strong>{incident.title}</strong>
                      <span className={`severity-badge ${incident.priority.toLowerCase()}`}>
                        {incident.priority}
                      </span>
                    </div>
                    <span>{incident.target} · {incident.status}</span>
                  </div>
                </div>
              ))}
              {activeIncidents.length === 0 && (
                <div className="empty-inline">
                  {apiCapabilities.incidents === false
                    ? "Endpoint /api/incidents belum aktif di backend."
                    : "Tidak ada insiden aktif."}
                </div>
              )}
            </div>

            <div className="panel-footer">
              <button type="button" className="text-link-button" onClick={onViewIncidents}>
                Lihat semua insiden <ArrowUpRight size={14} weight="regular" />
              </button>
            </div>
          </section>

          <section className="panel-surface">
            <div className="panel-header">
              <div>
                <h2>Deteksi Anomali</h2>
                <p>Hasil analisis model Isolation Forest terbaru.</p>
              </div>
            </div>

            <div className="compact-list">
              {recentAnomalies.map((anomaly) => (
                <div className="compact-row" key={anomaly.id}>
                  <div className="compact-row-icon accent">
                    <Brain size={15} weight="regular" />
                  </div>
                  <div className="compact-row-body">
                    <div className="compact-row-top">
                      <strong>{anomaly.title}</strong>
                      <span className={`severity-badge ${anomaly.severity.toLowerCase()}`}>
                        {anomaly.severity}
                      </span>
                    </div>
                    <span>{anomaly.target} · {anomaly.time}</span>
                  </div>
                </div>
              ))}
              {recentAnomalies.length === 0 && (
                <div className="empty-inline">
                  {apiCapabilities.anomalies === false
                    ? "Endpoint /api/detection-results belum aktif di backend."
                    : "Belum ada anomali terdeteksi."}
                </div>
              )}
            </div>

            <div className="panel-footer">
              <button type="button" className="text-link-button" onClick={onViewAnomalies}>
                Buka AI Anomalies <ArrowUpRight size={14} weight="regular" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
