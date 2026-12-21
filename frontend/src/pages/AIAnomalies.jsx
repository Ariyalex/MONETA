import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Brain,
  Clock,
  MagnifyingGlass,
  Pulse,
  X,
} from "@phosphor-icons/react";

function AIAnomalies({ anomalies = [], apiAvailable = true }) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [selectedAnomaly, setSelectedAnomaly] = useState(null);

  const filteredAnomalies = anomalies.filter((anomaly) => {
    const searchText = search.toLowerCase();
    const matchesSearch =
      anomaly.title.toLowerCase().includes(searchText) ||
      anomaly.target.toLowerCase().includes(searchText) ||
      anomaly.id.toLowerCase().includes(searchText);
    const matchesSeverity = severityFilter === "All" || anomaly.severity === severityFilter;
    return matchesSearch && matchesSeverity;
  });

  const linkedCount = anomalies.filter((item) => item.incidentId).length;
  const modelCount = new Set(anomalies.map((item) => item.modelName)).size;

  const scores = anomalies
    .map((item) => item.anomalyScore)
    .filter((value) => Number.isFinite(value));
  const averageScore =
    scores.length > 0
      ? (scores.reduce((total, value) => total + value, 0) / scores.length).toFixed(3)
      : "—";

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setSelectedAnomaly(null);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>AI Anomalies</h1>
          <p>Hasil deteksi anomali dari model Isolation Forest yang dikirim ke backend.</p>
        </div>
        <span className={`source-chip ${apiAvailable ? "ok" : "muted"}`}>
          {apiAvailable ? "API Deteksi Aktif" : "API Deteksi Belum Aktif"}
        </span>
      </div>

      {!apiAvailable && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>
            Endpoint <code>/api/detection-results</code> belum tersedia di <code>moneta-backend</code>. Hasil deteksi AI akan muncul otomatis setelah endpoint diaktifkan.
          </span>
        </div>
      )}

      <section className="summary-strip">
        <div className="summary-cell">
          <span>Total Deteksi</span>
          <strong>{anomalies.length}</strong>
        </div>
        <div className="summary-cell">
          <span>Terhubung ke Insiden</span>
          <strong>{linkedCount}</strong>
        </div>
        <div className="summary-cell">
          <span>Model Aktif</span>
          <strong>{modelCount}</strong>
        </div>
        <div className="summary-cell">
          <span>Rata-rata Skor</span>
          <strong>{averageScore}</strong>
        </div>
      </section>

      <section className="panel-surface">
        <div className="panel-header">
          <div>
            <h2>Daftar Deteksi Anomali</h2>
            <p>Riwayat hasil analisis metrik jaringan berdasarkan skor anomali.</p>
          </div>
        </div>

        <div className="target-toolbar">
          <label className="target-search">
            <MagnifyingGlass size={15} weight="regular" />
            <input
              type="search"
              placeholder="Cari anomali, target, atau ID..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="segmented-control">
            {["All", "Critical", "High", "Medium", "Low", "Unclassified"].map((item) => (
              <button
                key={item}
                type="button"
                className={severityFilter === item ? "active" : ""}
                onClick={() => setSeverityFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="stream-list">
          {filteredAnomalies.map((anomaly) => (
            <article className="stream-item" key={anomaly.id}>
              <div className={`stream-icon ${anomaly.severity.toLowerCase()}`}>
                <Brain size={18} weight="regular" />
              </div>

              <div className="stream-content">
                <div className="stream-top">
                  <div>
                    <span className="mono-sub">
                      {anomaly.modelName} · {anomaly.modelVersion}
                    </span>
                    <h3>{anomaly.title}</h3>
                  </div>
                  <span className={`severity-badge ${anomaly.severity.toLowerCase()}`}>
                    {anomaly.severity}
                  </span>
                </div>

                <p>{anomaly.description}</p>

                <div className="stream-meta">
                  <span>
                    <Pulse size={13} weight="regular" />
                    {anomaly.target}
                  </span>
                  <span>
                    <Clock size={13} weight="regular" />
                    {anomaly.time}
                  </span>
                  <span className="probe-type">{anomaly.category}</span>
                </div>
              </div>

              <button
                type="button"
                className="table-action"
                title="Detail anomali"
                aria-label={`Detail ${anomaly.title}`}
                onClick={() => setSelectedAnomaly(anomaly)}
              >
                <ArrowUpRight size={17} weight="regular" />
              </button>
            </article>
          ))}

          {filteredAnomalies.length === 0 && (
            <div className="empty-table">Belum ada data deteksi anomali.</div>
          )}
        </div>
      </section>

      {selectedAnomaly && (
        <div className="drawer-overlay" onClick={() => setSelectedAnomaly(null)}>
          <aside
            className="detail-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="anomaly-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="anomaly-drawer-title">{selectedAnomaly.title}</h2>
                <p>{selectedAnomaly.id}</p>
              </div>
              <button
                type="button"
                className="detail-close-button"
                onClick={() => setSelectedAnomaly(null)}
                aria-label="Tutup panel"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            <div className="detail-grid">
              <div>
                <span>Model</span>
                <strong>
                  {selectedAnomaly.modelName} {selectedAnomaly.modelVersion}
                </strong>
              </div>
              <div>
                <span>Target</span>
                <strong>{selectedAnomaly.target}</strong>
              </div>
              <div>
                <span>Keparahan</span>
                <strong>{selectedAnomaly.severity}</strong>
              </div>
              <div>
                <span>Skor Anomali</span>
                <strong>{selectedAnomaly.anomalyScore ?? "—"}</strong>
              </div>
              <div>
                <span>Kategori</span>
                <strong>{selectedAnomaly.category}</strong>
              </div>
              <div>
                <span>Waktu Deteksi</span>
                <strong>{selectedAnomaly.time}</strong>
              </div>
            </div>

            <div className="detail-meta-block">
              <span>Keterangan</span>
              <p>{selectedAnomaly.description}</p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default AIAnomalies;
