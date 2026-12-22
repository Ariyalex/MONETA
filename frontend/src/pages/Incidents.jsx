import { useEffect, useState } from "react";
import {
  DotsThree,
  MagnifyingGlass,
  Pulse,
  Warning,
  X,
} from "@phosphor-icons/react";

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

function Incidents({ incidents = [], apiAvailable = true, onUpdateIncident }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("Open");
  const [selectedNote, setSelectedNote] = useState("");

  const allIncidents = incidents.map((incident) => ({
    ...incident,
    priority: normalizePriority(incident),
    created: incident.created || incident.createdAt || "—",
    assignee: incident.assignee || "—",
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
    return () => window.removeEventListener("keydown", handleEscape);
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
          <h1>Incidents</h1>
          <p>Pantau, selidiki, dan catat penyelesaian insiden jaringan.</p>
        </div>
        <span className={`source-chip ${apiAvailable ? "ok" : "muted"}`}>
          {apiAvailable ? "API Insiden Aktif" : "API Insiden Belum Aktif"}
        </span>
      </div>

      {!apiAvailable && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>
            Endpoint <code>/api/incidents</code> belum tersedia di <code>moneta-backend</code>. Insiden baru akan tampil di sini setelah endpoint diaktifkan.
          </span>
        </div>
      )}

      <section className="summary-strip">
        <div className="summary-cell">
          <span>Total Insiden</span>
          <strong>{allIncidents.length}</strong>
        </div>
        <div className="summary-cell">
          <span>Open</span>
          <strong>{openCount}</strong>
        </div>
        <div className="summary-cell">
          <span>Investigating</span>
          <strong>{investigatingCount}</strong>
        </div>
        <div className="summary-cell">
          <span>Resolved</span>
          <strong>{resolvedCount}</strong>
        </div>
      </section>

      <section className="panel-surface">
        <div className="panel-header">
          <div>
            <h2>Manajemen Insiden</h2>
            <p>Daftar insiden yang dihasilkan dari rule-based dan deteksi anomali.</p>
          </div>
        </div>

        <div className="target-toolbar">
          <label className="target-search">
            <MagnifyingGlass size={15} weight="regular" />
            <input
              type="search"
              aria-label="Cari insiden"
              placeholder="Cari insiden, ID, atau target..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="segmented-control">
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

        <div className="stream-list">
          {filteredIncidents.map((incident) => (
            <article className="stream-item" key={incident.id}>
              <div className={`stream-icon ${incident.priority.toLowerCase()}`}>
                <Warning size={18} weight="regular" />
              </div>

              <div className="stream-content">
                <div className="stream-top">
                  <div>
                    <span className="mono-sub">{incident.id}</span>
                    <h3>{incident.title}</h3>
                  </div>
                  <div className="incident-badges">
                    <span className={`severity-badge ${incident.priority.toLowerCase()}`}>
                      {incident.priority}
                    </span>
                    <span className={`incident-status-badge ${incident.status.toLowerCase()}`}>
                      {incident.status}
                    </span>
                  </div>
                </div>

                <p>{incident.description}</p>

                <div className="stream-meta">
                  <span>{incident.target || "Tanpa target"}</span>
                  <span>{incident.created}</span>
                </div>
              </div>

              <button
                type="button"
                className="table-action"
                title="Detail insiden"
                aria-label={`Detail ${incident.id}`}
                onClick={() => openDetail(incident)}
              >
                <DotsThree size={18} weight="bold" />
              </button>
            </article>
          ))}

          {filteredIncidents.length === 0 && (
            <div className="empty-table">Tidak ada insiden ditemukan.</div>
          )}
        </div>

        <div className="table-footer">
          Menampilkan {filteredIncidents.length} dari {allIncidents.length} insiden
        </div>
      </section>

      {selectedIncident && (
        <div className="drawer-overlay" onClick={closeDetail}>
          <aside
            className="detail-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="incident-detail-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="incident-detail-title">{selectedIncident.title}</h2>
                <p>{selectedIncident.id}</p>
              </div>
              <button
                type="button"
                className="detail-close-button"
                onClick={closeDetail}
                aria-label="Tutup panel"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            <div className="detail-grid">
              <div>
                <span>Status</span>
                <strong>{selectedStatus}</strong>
              </div>
              <div>
                <span>Prioritas</span>
                <strong>{selectedIncident.priority}</strong>
              </div>
              <div>
                <span>Target</span>
                <strong>{selectedIncident.target || "—"}</strong>
              </div>
              <div>
                <span>Waktu Deteksi</span>
                <strong>{selectedIncident.created}</strong>
              </div>
            </div>

            <div className="detail-meta-block">
              <span>Deskripsi</span>
              <p>{selectedIncident.description || "Tidak ada deskripsi tambahan."}</p>
            </div>

            <div className="detail-form">
              <label htmlFor="incident-status">
                Ubah Status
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
                    <option key={status} value={titleCase(status)}>
                      {titleCase(status)}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="incident-note">
                Catatan Penanganan
                <textarea
                  id="incident-note"
                  placeholder="Tambahkan catatan pemeriksaan..."
                  rows={3}
                  value={selectedNote}
                  onChange={(event) => setSelectedNote(event.target.value)}
                />
              </label>
            </div>

            <div className="detail-modal-actions">
              <button type="button" className="secondary-button" onClick={closeDetail}>
                Tutup
              </button>
              <button type="button" className="primary-button" onClick={handleSave}>
                Simpan Penanganan
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default Incidents;
