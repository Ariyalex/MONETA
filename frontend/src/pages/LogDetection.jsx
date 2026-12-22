import { useState } from "react";
import { MagnifyingGlass, Pulse, ShieldWarning } from "@phosphor-icons/react";

function LogDetection({ anomalies = [], apiAvailable = true }) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");

  const logs = anomalies.map((anomaly) => ({
    id: anomaly.id,
    source: anomaly.target,
    event: anomaly.title,
    severity: anomaly.severity,
    time: anomaly.time,
  }));

  const filteredLogs = logs.filter((log) => {
    const query = search.toLowerCase();
    const matchesSearch = `${log.id} ${log.source} ${log.event}`.toLowerCase().includes(query);
    const matchesSeverity = severityFilter === "All" || log.severity === severityFilter;
    return matchesSearch && matchesSeverity;
  });

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>Log Detection</h1>
          <p>Catatan hasil deteksi anomali dari endpoint yang dipantau.</p>
        </div>
        <span className={`source-chip ${apiAvailable ? "ok" : "muted"}`}>
          {apiAvailable ? "Stream Deteksi Aktif" : "API Deteksi Belum Aktif"}
        </span>
      </div>

      {!apiAvailable && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>
            Endpoint <code>/api/detection-results</code> belum tersedia di <code>moneta-backend</code>. Catatan deteksi akan tampil otomatis saat backend menyediakan endpoint tersebut.
          </span>
        </div>
      )}

      <section className="panel-surface">
        <div className="panel-header">
          <div>
            <h2>Catatan Deteksi Terbaru</h2>
            <p>Menampilkan rekaman deteksi anomali yang tersedia dari backend.</p>
          </div>
        </div>

        <div className="target-toolbar">
          <label className="target-search">
            <MagnifyingGlass size={15} weight="regular" />
            <input
              type="search"
              placeholder="Cari ID, sumber target, atau peristiwa..."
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
          {filteredLogs.map((log) => (
            <article className="stream-item" key={log.id}>
              <div className={`stream-icon ${log.severity.toLowerCase()}`}>
                {log.severity === "High" || log.severity === "Critical" ? (
                  <ShieldWarning size={17} weight="regular" />
                ) : (
                  <Pulse size={17} weight="regular" />
                )}
              </div>
              <div className="stream-content">
                <div className="stream-top">
                  <span className="mono-sub">{log.id}</span>
                  <span className={`severity-badge ${log.severity.toLowerCase()}`}>
                    {log.severity}
                  </span>
                </div>
                <h3>{log.event}</h3>
                <div className="stream-meta">
                  <span>{log.source}</span>
                  <span>{log.time}</span>
                </div>
              </div>
            </article>
          ))}
          {filteredLogs.length === 0 && (
            <div className="empty-table">Belum ada catatan deteksi yang cocok.</div>
          )}
        </div>
      </section>
    </div>
  );
}

export default LogDetection;
