import { useState } from "react";
import { MagnifyingGlass, Pulse, ShieldWarning } from "@phosphor-icons/react";
import Pagination from "../components/Pagination";

const PAGE_SIZE = 10;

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

function LogDetection({ anomalies = [], targets = [], apiAvailable = true }) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [targetFilter, setTargetFilter] = useState("All");
  const [page, setPage] = useState(1);

  const logs = anomalies.map((anomaly) => ({
    id: anomaly.id,
    source: anomaly.target,
    event: anomaly.title,
    severity: anomaly.severity,
    time: anomaly.time,
    targetKey: getAnomalyTargetKey(anomaly, targets),
    targetAddress:
      anomaly.targetAddress ||
      anomaly.target?.address ||
      anomaly.target?.ipAddress ||
      "",
    targetName: anomaly.targetName || anomaly.target?.name || anomaly.target || "",
  }));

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

    logs.forEach((log) => {
      const key = log.targetKey;
      if (options.has(key)) return;

      options.set(key, {
        value: key,
        label: log.targetName || log.targetAddress || "Tanpa target",
        address: log.targetAddress,
      });
    });

    return Array.from(options.values()).sort((a, b) =>
      a.label.localeCompare(b.label, "id-ID"),
    );
  })();

  const filteredLogs = logs.filter((log) => {
    const query = search.toLowerCase();
    const matchesSearch = `${log.id} ${log.source} ${log.event}`.toLowerCase().includes(query);
    const matchesSeverity = severityFilter === "All" || log.severity === severityFilter;
    const matchesTarget = targetFilter === "All" || log.targetKey === targetFilter;
    return matchesSearch && matchesSeverity && matchesTarget;
  });

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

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
          <div className="toolbar-filters">
            <label className="target-search">
              <MagnifyingGlass size={15} weight="regular" />
              <input
                type="search"
                aria-label="Cari log deteksi"
                placeholder="Cari ID, sumber target, atau peristiwa..."
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>

            <select
              className="chart-target-select"
              aria-label="Filter target log deteksi"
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
                  {option.address && option.address !== option.label
                    ? ` (${option.address})`
                    : ""}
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
          {pagedLogs.map((log) => (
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

        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredLogs.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemLabel="log"
        />
      </section>
    </div>
  );
}

export default LogDetection;
