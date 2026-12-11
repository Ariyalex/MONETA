import { useState } from "react";
import { AlertTriangle, ArrowUpRight, BrainCircuit, Clock, Network, TrendingUp } from "lucide-react";
import NetworkChart from "../components/NetworkChart";

function Dashboard({
  summary,
  targets,
  incidents,
  anomalies,
  onAddTarget,
  onViewIncidents,
  onViewAnomalies,
}) {
  const [range, setRange] = useState("1h");
  const chartTarget = targets.find((target) => target.isActive);
  const activeIncidents = incidents.filter(
    (incident) => incident.status !== "Resolved" && incident.status !== "Ignored",
  );
  const recentAnomalies = anomalies.slice(0, 3);

  const metrics = [
    {
      title: "TOTAL TARGETS",
      value: summary?.targets.total ?? targets.length,
      detail: `${summary?.targets.active ?? 0} active · ${summary?.targets.inactive ?? 0} paused`,
      icon: Network,
      color: "cyan",
    },
    {
      title: "ACTIVE INCIDENTS",
      value: (summary?.incidents.byStatus.OPEN ?? 0) + (summary?.incidents.byStatus.INVESTIGATING ?? 0),
      detail: "Open or under investigation",
      icon: AlertTriangle,
      color: "red",
    },
    {
      title: "AI ANOMALIES",
      value: summary?.detections.anomalies ?? anomalies.length,
      detail: "Detected in the past 24 hours",
      icon: BrainCircuit,
      color: "purple",
    },
  ];

  return (
    <div className="dashboard">
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK OPERATIONS CENTER</span>
          <h1>Overview Dashboard</h1>
          <p>Real-time visibility into your network infrastructure.</p>
        </div>
        <div className="dashboard-actions" style={{ display: "flex", gap: "12px" }}>
          <button className="primary-button" onClick={onAddTarget}>+ Add Target</button>
        </div>
      </div>

      <div className="system-banner">
        <div className="system-banner-left">
          <span className="online-dot"></span>
          <div>
            <h3>{summary?.targets.prometheusAvailable ? "MONITORING SERVICE CONNECTED" : "MONITORING STATUS UNKNOWN"}</h3>
            <p>Prometheus · Blackbox Exporter · AI Engine</p>
          </div>
        </div>
        <div className="system-banner-right">
          <h2>{summary?.targets.up ?? "—"}</h2>
          <span>TARGETS UP</span>
        </div>
      </div>

      <div className="metrics-grid">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <div className="metric-card" key={metric.title}>
              <div className="metric-header">
                <span>{metric.title}</span>
                <div className={`metric-icon ${metric.color}`}><Icon size={19} /></div>
              </div>
              <h2>{metric.value}</h2>
              <p><TrendingUp size={13} />{metric.detail}</p>
            </div>
          );
        })}
      </div>

      <section className="dashboard-panel network-panel">
        <div className="panel-header">
          <div>
            <h2>Network Performance</h2>
            <p>{chartTarget ? `Probe latency · ${chartTarget.name}` : "Add an active target to view monitoring history."}</p>
          </div>
          <div className="chart-filters">
            {["1h", "6h", "24h", "7d"].map((item) => (
              <button key={item} className={range === item ? "active" : ""} onClick={() => setRange(item)}>
                {item.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <NetworkChart target={chartTarget} range={range} />
        <div className="probe-row">
          {chartTarget && <div><span className={`probe-dot ${chartTarget.probeType.toLowerCase()}`}></span>{chartTarget.probeType}</div>}
        </div>
      </section>

      <div className="dashboard-lower-grid">
        <section className="dashboard-panel anomaly-panel">
          <div className="section-heading">
            <div>
              <div className="section-title"><BrainCircuit size={17} /><h2>AI Anomaly Stream</h2></div>
              <p>Recent anomaly detections from the API</p>
            </div>
            <span className="live-tag"><span></span>LIVE</span>
          </div>
          <div className="anomaly-list">
            {recentAnomalies.map((anomaly) => (
              <div className="anomaly-item" key={anomaly.id}>
                <div className={`anomaly-icon ${anomaly.severity.toLowerCase()}`}><BrainCircuit size={17} /></div>
                <div className="anomaly-content">
                  <div className="anomaly-title-row">
                    <h3>{anomaly.title}</h3>
                    <span className={`severity-badge ${anomaly.severity.toLowerCase()}`}>{anomaly.severity}</span>
                  </div>
                  <span className="anomaly-target">{anomaly.target}</span>
                  <p>{anomaly.description}</p>
                  <span className="anomaly-time"><Clock size={11} />{anomaly.time}</span>
                </div>
              </div>
            ))}
            {recentAnomalies.length === 0 && <div className="empty-table">No anomaly detections.</div>}
          </div>
          <button className="panel-footer-button" onClick={onViewAnomalies}>View all anomalies <ArrowUpRight size={14} /></button>
        </section>

        <section className="dashboard-panel incidents-panel">
          <div className="section-heading">
            <div>
              <div className="section-title"><AlertTriangle size={17} /><h2>Incidents</h2></div>
              <p>Network issues that require attention</p>
            </div>
            <span className="incident-count">{String(activeIncidents.length).padStart(2, "0")} ACTIVE</span>
          </div>
          <div className="incident-list">
            {activeIncidents.slice(0, 5).map((incident) => (
              <div className="incident-item" key={incident.id}>
                <div className="incident-main">
                  <div className="incident-icon"><AlertTriangle size={17} /></div>
                  <div className="incident-info"><h3>{incident.title}</h3><span>{incident.target}</span></div>
                  <span className={`severity-badge ${incident.priority.toLowerCase()}`}>{incident.priority}</span>
                </div>
                <div className="incident-details">
                  <span>{incident.incidentType}</span>
                  <span className="incident-status">{incident.status}</span>
                  <span className="incident-time">{incident.created}</span>
                </div>
                <span className="incident-id">{incident.id}</span>
              </div>
            ))}
            {activeIncidents.length === 0 && <div className="empty-table">No active incidents.</div>}
          </div>
          <button className="panel-footer-button" onClick={onViewIncidents}>View all incidents <ArrowUpRight size={14} /></button>
        </section>
      </div>
    </div>
  );
}

export default Dashboard;
