import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Brain,
  Clock,
  MagnifyingGlass,
  Pulse,
  X,
} from "@phosphor-icons/react";
import Pagination from "../components/Pagination";

const PAGE_SIZE = 8;

const getAnomalyTargetKey = (anomaly, targets = []) => {
  if (anomaly.targetId) return anomaly.targetId;
  if (anomaly.target?.id) return anomaly.target.id;

  const name =
    anomaly.targetName ||
    (typeof anomaly.target === "string" ? anomaly.target : anomaly.target?.name) ||
    "";
  const address =
    anomaly.targetAddress ||
    anomaly.target?.address ||
    anomaly.target?.ipAddress ||
    "";
  const matchedTarget = targets.find(
    (target) =>
      (name && target.name === name) || (address && target.address === address),
  );

  if (matchedTarget?.id) return matchedTarget.id;
  if (name) return `name:${name}`;
  if (address) return `name:${address}`;
  return "name:—";
};

const getAnomalyIncidentKey = (anomaly) =>
  anomaly.incidentId || anomaly.incident?.id || "";

function AIAnomalies({
  anomalies = [],
  targets = [],
  incidents = [],
  apiAvailable = true,
}) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [targetFilter, setTargetFilter] = useState("All");
  const [incidentFilter, setIncidentFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [selectedAnomaly, setSelectedAnomaly] = useState(null);

  const anomaliesWithTarget = anomalies.map((anomaly) => ({
    ...anomaly,
    targetKey: getAnomalyTargetKey(anomaly, targets),
    incidentKey: getAnomalyIncidentKey(anomaly),
  }));

  const incidentOptions = (() => {
    const options = new Map();

    incidents.forEach((incident) => {
      if (!incident.id) return;
      options.set(incident.id, {
        value: incident.id,
        label: incident.title || incident.incidentType || `Insiden ${incident.id.slice(0, 8)}`,
        meta: incident.status || "",
      });
    });

    anomaliesWithTarget.forEach((anomaly) => {
      const key = anomaly.incidentKey;
      if (!key || options.has(key)) return;

      options.set(key, {
        value: key,
        label: anomaly.incident?.title || `Insiden ${key.slice(0, 8)}`,
        meta: anomaly.incident?.status || "",
      });
    });

    return Array.from(options.values()).sort((a, b) =>
      a.label.localeCompare(b.label, "id-ID"),
    );
  })();

  const targetOptions = (() => {
    const options = new Map();

    targets.forEach((target, index) => {
      const value = target.id || `name:${target.name || target.address || index}`;
      options.set(value, {
        value,
        label: target.name || target.address || "Tanpa target",
        address: target.address || "",
      });
    });

    anomaliesWithTarget.forEach((anomaly) => {
      const key = anomaly.targetKey;
      if (options.has(key)) return;

      const address =
        anomaly.targetAddress ||
        anomaly.target?.address ||
        anomaly.target?.ipAddress ||
        "";
      options.set(key, {
        value: key,
        label: anomaly.target || anomaly.targetName || address || "Tanpa target",
        address,
      });
    });

    return Array.from(options.values()).sort((a, b) =>
      a.label.localeCompare(b.label, "id-ID"),
    );
  })();

  const filteredAnomalies = anomaliesWithTarget.filter((anomaly) => {
    const searchText = search.toLowerCase();
    const matchesSearch =
      anomaly.title.toLowerCase().includes(searchText) ||
      anomaly.target.toLowerCase().includes(searchText) ||
      anomaly.id.toLowerCase().includes(searchText) ||
      (anomaly.incident?.title || "").toLowerCase().includes(searchText);
    const matchesSeverity = severityFilter === "All" || anomaly.severity === severityFilter;
    const matchesTarget = targetFilter === "All" || anomaly.targetKey === targetFilter;
    const matchesIncident =
      incidentFilter === "All" || anomaly.incidentKey === incidentFilter;
    return matchesSearch && matchesSeverity && matchesTarget && matchesIncident;
  });

  const totalPages = Math.max(1, Math.ceil(filteredAnomalies.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedAnomalies = filteredAnomalies.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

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
          <div className="toolbar-filters">
            <label className="target-search">
              <MagnifyingGlass size={15} weight="regular" />
              <input
                type="search"
                aria-label="Cari anomali"
                placeholder="Cari anomali, target, atau ID..."
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>

            <select
              className="chart-target-select"
              aria-label="Filter target anomali"
              value={targetFilter}
              onChange={(event) => {
                setTargetFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="All">Semua Target</option>
              {targetOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                  {option.address && option.address !== option.label ? ` (${option.address})` : ""}
                </option>
              ))}
            </select>

            <select
              className="chart-target-select"
              aria-label="Filter insiden anomali"
              value={incidentFilter}
              onChange={(event) => {
                setIncidentFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="All">Semua Insiden</option>
              {incidentOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                  {option.meta ? ` · ${option.meta}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="segmented-control">
            {["All", "Critical", "High", "Medium", "Low", "Unclassified"].map((item) => (
              <button
                key={item}
                type="button"
                className={severityFilter === item ? "active" : ""}
                onClick={() => {
                  setSeverityFilter(item);
                  setPage(1);
                }}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="stream-list">
          {pagedAnomalies.map((anomaly) => (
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

        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredAnomalies.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemLabel="anomali"
        />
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
