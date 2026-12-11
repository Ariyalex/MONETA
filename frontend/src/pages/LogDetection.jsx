import { useState } from "react";
import { Activity, Search, ShieldAlert } from "lucide-react";

function LogDetection({ anomalies = [] }) {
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
          <div className="eyebrow">MONITORING / LOG ANALYSIS</div>
          <h1>Log Detection</h1>
          <p>Review AI detection results from monitored network endpoints.</p>
        </div>
        <span className="ai-engine-status">
          <span></span>
          DETECTION ACTIVE
        </span>
      </div>

      <section className="dashboard-panel log-page-panel">
        <div className="panel-header">
          <div>
            <h2>Recent Detection Results</h2>
            <p>Live anomaly records. Raw log ingestion is not exposed by the current API.</p>
          </div>
          <span className="panel-tag">LOG STREAM</span>
        </div>

        <div className="target-toolbar">
          <label className="target-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search ID, source, or event..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="target-filters">
            {["All", "Critical", "High", "Medium", "Low", "Unclassified"].map((item) => (
              <button key={item} className={severityFilter === item ? "active" : ""} onClick={() => setSeverityFilter(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="log-list">
          {filteredLogs.map((log) => (
            <article className="log-item" key={log.id}>
              <div className="log-item-icon">
                {log.severity === "High" ? <ShieldAlert size={18} /> : <Activity size={18} />}
              </div>
              <div className="log-item-content">
                <div className="log-item-heading">
                  <span className="anomaly-id">{log.id}</span>
                  <span className={`severity-badge ${log.severity.toLowerCase()}`}>{log.severity}</span>
                </div>
                <h3>{log.event}</h3>
                <div className="log-item-meta">
                  <span>{log.source}</span>
                  <span>{log.time}</span>
                </div>
              </div>
            </article>
          ))}
          {filteredLogs.length === 0 && <div className="empty-table">No anomaly detection results found.</div>}
        </div>
      </section>
    </div>
  );
}

export default LogDetection;