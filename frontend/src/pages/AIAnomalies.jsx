import { useState, useEffect } from "react";
import { BrainCircuit, Search, Activity, AlertTriangle, ShieldCheck, Clock, ArrowUpRight, Zap, X } from "lucide-react";

function AIAnomalies({ anomalies = [] }) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [selectedAnomaly, setSelectedAnomaly] = useState(null);

  const filteredAnomalies = anomalies.filter((anomaly) => {
    const searchText = search.toLowerCase();

    const matchesSearch = anomaly.title.toLowerCase().includes(searchText) || anomaly.target.toLowerCase().includes(searchText) || anomaly.id.toLowerCase().includes(searchText);

    const matchesSeverity = severityFilter === "All" || anomaly.severity === severityFilter;

    return matchesSearch && matchesSeverity;
  });

  const linkedCount = anomalies.filter((item) => item.incidentId).length;
  const modelCount = new Set(anomalies.map((item) => item.modelName)).size;

  const scores = anomalies.map((item) => item.anomalyScore).filter((value) => Number.isFinite(value));
  const averageScore = scores.length > 0 ? (scores.reduce((total, value) => total + value, 0) / scores.length).toFixed(3) : "—";

  const openDetail = (anomaly) => {
    setSelectedAnomaly(anomaly);
  };

  const closeDetail = () => {
    setSelectedAnomaly(null);
  };

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closeDetail();
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <div className="eyebrow">INTELLIGENCE / DETECTION</div>
          <h1>AI Anomalies</h1>
          <p>AI-powered detection results returned by the MONETA backend.</p>
        </div>

        <span className="ai-engine-status">
          <span></span>
          AI ENGINE ACTIVE
        </span>
      </div>

      <div className="target-summary-grid">
        <div className="target-summary-card">
          <div className="target-summary-icon purple">
            <BrainCircuit size={19} />
          </div>
          <div>
            <p>Total Detections</p>
            <h2>{anomalies.length}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon red">
            <AlertTriangle size={19} />
          </div>
          <div>
            <p>Linked to Incidents</p>
            <h2>{linkedCount}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon orange">
            <Activity size={19} />
          </div>
          <div>
            <p>Models</p>
            <h2>{modelCount}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon green">
            <ShieldCheck size={19} />
          </div>
          <div>
            <p>Avg. Anomaly Score</p>
            <h2>
              {averageScore}
            </h2>
          </div>
        </div>
      </div>

      <section className="dashboard-panel anomaly-page-panel">
        <div className="panel-header">
          <div>
            <h2>Detection Stream</h2>
            <p>Recently detected network anomalies.</p>
          </div>
          <span className="panel-tag">AI MONITORING</span>
        </div>

        <div className="target-toolbar">
          <div className="target-search">
            <Search size={16} />
            <input type="text" placeholder="Search anomaly, target, or ID..." value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>

          <div className="target-filters">
            {["All", "Critical", "High", "Medium", "Low", "Unclassified"].map((item) => (
              <button key={item} className={severityFilter === item ? "active" : ""} onClick={() => setSeverityFilter(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="anomaly-page-list">
          {filteredAnomalies.map((anomaly) => (
            <article className="anomaly-page-item" key={anomaly.id}>
              <div className={`anomaly-page-icon ${anomaly.severity.toLowerCase()}`}>
                <BrainCircuit size={20} />
              </div>

              <div className="anomaly-page-content">
                <div className="anomaly-page-top">
                  <div>
                    <span className="anomaly-id">{anomaly.modelName} · {anomaly.modelVersion}</span>
                    <h3>{anomaly.title}</h3>
                  </div>

                  <span className={`severity-badge ${anomaly.severity.toLowerCase()}`}>{anomaly.severity}</span>
                </div>

                <p>{anomaly.description}</p>

                <div className="anomaly-page-meta">
                  <span>
                    <Activity size={13} />
                    {anomaly.target}
                  </span>

                  <span>
                    <Clock size={13} />
                    {anomaly.time}
                  </span>

                  <span className="anomaly-category">{anomaly.category}</span>
                </div>
              </div>

              <button className="table-action" title="View anomaly details" onClick={() => openDetail(anomaly)}>
                <ArrowUpRight size={17} />
              </button>
            </article>
          ))}

          {filteredAnomalies.length === 0 && <div className="empty-table">No anomalies found.</div>}
        </div>

        <div className="ai-insight">
          <Zap size={17} />
          <div>
            <strong>AI Detection Insight</strong>
            <p>Data berasal dari endpoint detection-results dan menampilkan score yang dikembalikan backend.</p>
          </div>
        </div>
      </section>

      {selectedAnomaly && (
        <div className="detail-overlay" onClick={closeDetail}>
          <div className="detail-modal" onClick={(event) => event.stopPropagation()}>
            <div className="detail-modal-header">
              <div>
                <h2>Anomaly Details</h2>
                <p>{selectedAnomaly.id}</p>
              </div>

              <button className="detail-close-button" onClick={closeDetail} title="Close">
                <X size={19} />
              </button>
            </div>

            <div className="detail-main-info">
              <div className="detail-large-icon">
                <BrainCircuit size={25} />
              </div>

              <div>
                <h3>{selectedAnomaly.title}</h3>
                <p>{selectedAnomaly.target}</p>
              </div>

              <span className={`severity-badge ${selectedAnomaly.severity.toLowerCase()}`}>{selectedAnomaly.severity}</span>
            </div>

            <div className="detail-grid">
              <div className="detail-grid-item">
                <span>Anomaly ID</span>
                <strong>{selectedAnomaly.modelName} {selectedAnomaly.modelVersion}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Target</span>
                <strong>{selectedAnomaly.target}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Severity</span>
                <strong>{selectedAnomaly.severity}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Category</span>
                <strong>{selectedAnomaly.category}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Anomaly Score</span>
                <strong>{selectedAnomaly.anomalyScore ?? "—"}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Detected Value</span>
                <strong>{selectedAnomaly.value}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Time</span>
                <strong>{selectedAnomaly.time}</strong>
              </div>
              <div className="detail-grid-item">
                <span>Description</span>
                <strong>{selectedAnomaly.description}</strong>
              </div>
            </div>

            <div className="detail-modal-actions">
              <span>{selectedAnomaly.incidentId ? "Linked incident" : "No linked incident"}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AIAnomalies;
