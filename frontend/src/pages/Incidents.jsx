import { useState, useEffect } from "react";
import { Search, AlertTriangle, Clock, CheckCircle2, ShieldAlert, MoreHorizontal, X } from "lucide-react";

const normalizePriority = (incident) => {
  const priority = incident.priority;

  if (priority) {
    return `${priority.charAt(0).toUpperCase()}${priority.slice(1).toLowerCase()}`;
  }

  const severity = (incident.severity || "").toLowerCase();
  if (severity === "critical") return "Critical";
  if (severity === "high" || severity === "warning") return "High";
  if (severity === "low") return "Low";
  return "Medium";
};

const titleCase = (value = "") =>
  value.toLowerCase().replace(/(^|_)\w/g, (letter) => letter.replace("_", " ").toUpperCase());

function Incidents({ incidents = [], onUpdateIncident }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("Open");
  const [selectedNote, setSelectedNote] = useState("");

  const allIncidents = incidents.map((incident) => ({
    ...incident,
    priority: normalizePriority(incident),
    created: incident.created || incident.createdAt || "Just now",
    assignee: incident.assignee || "Unassigned",
    status: incident.status || "Open",
  }));

  const filteredIncidents = allIncidents.filter((incident) => {
    const searchText = search.trim().toLowerCase();
    const matchesSearch =
      searchText === "" ||
      (incident.title || "").toLowerCase().includes(searchText) ||
      (incident.id || "").toLowerCase().includes(searchText) ||
      (incident.target || "").toLowerCase().includes(searchText);
    const matchesStatus = statusFilter === "All" || incident.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const openCount = allIncidents.filter((item) => item.status === "Open").length;
  const investigatingCount = allIncidents.filter((item) => item.status === "Investigating").length;
  const resolvedCount = allIncidents.filter((item) => item.status === "Resolved").length;

  const openDetail = (incident) => {
    setSelectedIncident(incident);
    setSelectedStatus(incident.status);
    setSelectedNote(incident.note || "");
  };

  const closeDetail = () => {
    setSelectedIncident(null);
    setSelectedNote("");
  };

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setSelectedIncident(null);
        setSelectedNote("");
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleSave = async () => {
    const saved = await onUpdateIncident?.({
      ...selectedIncident,
      status: selectedStatus,
      note: selectedNote.trim(),
    });
    if (saved) closeDetail();
  };

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <div className="eyebrow">OPERATIONS / INCIDENT MANAGEMENT</div>
          <h1>Incidents</h1>
          <p>Track, investigate, and manage network incidents.</p>
        </div>
      </div>

      <div className="target-summary-grid">
        <div className="target-summary-card">
          <div className="target-summary-icon red">
            <AlertTriangle size={19} />
          </div>
          <div>
            <p>Total Incidents</p>
            <h2>{allIncidents.length}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon orange">
            <Clock size={19} />
          </div>
          <div>
            <p>Open</p>
            <h2>{openCount}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon purple">
            <ShieldAlert size={19} />
          </div>
          <div>
            <p>Investigating</p>
            <h2>{investigatingCount}</h2>
          </div>
        </div>

        <div className="target-summary-card">
          <div className="target-summary-icon green">
            <CheckCircle2 size={19} />
          </div>
          <div>
            <p>Resolved</p>
            <h2>{resolvedCount}</h2>
          </div>
        </div>
      </div>

      <section className="dashboard-panel incident-page-panel">
        <div className="panel-header">
          <div>
            <h2>Incident Management</h2>
            <p>Review and manage detected network incidents.</p>
          </div>
          <span className="panel-tag">OPERATIONS CENTER</span>
        </div>

        <div className="target-toolbar">
          <div className="target-search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search incidents"
              placeholder="Search incident, ID, or target..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="target-filters">
            {["All", "Open", "Investigating", "Resolved", "Ignored"].map((item) => (
              <button
                key={item}
                type="button"
                className={statusFilter === item ? "active" : ""}
                onClick={() => setStatusFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="incident-page-list">
          {filteredIncidents.map((incident) => (
            <article className="incident-page-item" key={incident.id}>
              <div className={`incident-priority-icon ${incident.priority.toLowerCase()}`}>
                <AlertTriangle size={19} />
              </div>

              <div className="incident-page-content">
                <div className="incident-page-title">
                  <div>
                    <span className="incident-id-label">{incident.id}</span>
                    <h3>{incident.title}</h3>
                  </div>

                  <span className={`priority-badge ${incident.priority.toLowerCase()}`}>{incident.priority}</span>
                </div>

                <p>{incident.description}</p>

                <div className="incident-page-meta">
                  <span>{incident.target || "No target selected"}</span>
                  <span>{incident.created}</span>
                  <span>Assigned: {incident.assignee}</span>
                </div>
              </div>

              <div className="incident-page-actions">
                <span className={`incident-status-badge ${incident.status.toLowerCase()}`}>{incident.status}</span>

                <button
                  type="button"
                  className="table-action"
                  title="View incident details"
                  aria-label={`View details for ${incident.id}`}
                  onClick={() => openDetail(incident)}
                >
                  <MoreHorizontal size={18} />
                </button>
              </div>
            </article>
          ))}

          {filteredIncidents.length === 0 && <div className="empty-table">No incidents found.</div>}
        </div>

        <div className="table-footer">
          Showing {filteredIncidents.length} of {allIncidents.length} incidents
        </div>
      </section>

      {/* Detail Modal */}
      {selectedIncident && (
        <div className="detail-overlay" onClick={closeDetail}>
          <div
            className="detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="incident-detail-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-modal-header">
              <div>
                <span className="detail-eyebrow">INCIDENT MANAGEMENT</span>
                <h2 id="incident-detail-title">Incident Details</h2>
                <p>{selectedIncident.id}</p>
              </div>

              <button
                type="button"
                className="detail-close-button"
                onClick={closeDetail}
                title="Close"
                aria-label="Close incident details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="detail-main-info">
              <div className="detail-large-icon">
                <AlertTriangle size={28} />
              </div>
              <div>
                <span className={`priority-badge ${selectedIncident.priority.toLowerCase()}`}>{selectedIncident.priority} Priority</span>
                <h3>{selectedIncident.title}</h3>
                <p>{selectedIncident.description || "No description provided."}</p>
              </div>
            </div>

            <div className="detail-grid">
              <div>
                <span>Incident ID</span>
                <strong>{selectedIncident.id}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{selectedStatus}</strong>
              </div>
              <div>
                <span>Target</span>
                <strong>{selectedIncident.target || "—"}</strong>
              </div>
              <div>
                <span>Assignee</span>
                <strong>{selectedIncident.assignee}</strong>
              </div>
              <div>
                <span>Created</span>
                <strong>{selectedIncident.created}</strong>
              </div>
              <div>
                <span>Priority</span>
                <strong>{selectedIncident.priority}</strong>
              </div>
            </div>

            <div className="detail-section">
              <h4>Handling Timeline</h4>
              <div className="detail-timeline">
                <div className="detail-timeline-item">
                  <span className="detail-timeline-dot" />
                  <div>
                    <strong>Incident detected</strong>
                    <p>{selectedIncident.created}</p>
                  </div>
                </div>
                <div className="detail-timeline-item">
                  <span className="detail-timeline-dot" />
                  <div>
                    <strong>Current status</strong>
                    <p>{selectedStatus}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="detail-section detail-handling">
              <h4>Record Handling</h4>
              <label htmlFor="incident-status">Update Status</label>
              <select
                id="incident-status"
                value={selectedStatus}
                onChange={(event) => setSelectedStatus(event.target.value)}
              >
                {(selectedIncident.apiStatus === "OPEN"
                  ? ["OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"]
                  : selectedIncident.apiStatus === "INVESTIGATING"
                    ? ["INVESTIGATING", "OPEN", "RESOLVED", "IGNORED"]
                    : selectedIncident.apiStatus === "RESOLVED"
                      ? ["RESOLVED", "OPEN"]
                      : ["IGNORED", "OPEN"]
                ).map((status) => (
                  <option key={status} value={titleCase(status)}>{titleCase(status)}</option>
                ))}
              </select>

              <label htmlFor="incident-note">Notes</label>
              <textarea
                id="incident-note"
                placeholder="Add a note..."
                rows={3}
                value={selectedNote}
                onChange={(event) => setSelectedNote(event.target.value)}
              />
            </div>

            <div className="detail-modal-actions">
              <button type="button" className="primary-button" onClick={handleSave}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Incidents;
