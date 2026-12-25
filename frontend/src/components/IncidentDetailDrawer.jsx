import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { getIncidentEvents } from "../services/incidentService";
import { getIncidentDetectionResults } from "../services/detectionResultService";

const titleCase = (value = "") =>
  value.toLowerCase().replace(/(^|_)\w/g, (letter) => letter.replace("_", " ").toUpperCase());

const formatEventTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getEventLabel = (event) => {
  switch (event.eventType) {
    case "STATUS_CHANGED":
      return "Status Diubah";
    case "SEVERITY_CHANGED":
      return "Prioritas Diubah";
    case "NOTE_ADDED":
      return "Catatan Ditambahkan";
    case "NOTE_CHANGED":
      return "Catatan Diperbarui";
    default:
      return titleCase(event.eventType || "Perubahan");
  }
};

const getAvailableStatuses = (apiStatus) => {
  if (apiStatus === "OPEN") return ["OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"];
  if (apiStatus === "INVESTIGATING") return ["INVESTIGATING", "OPEN", "RESOLVED", "IGNORED"];
  if (apiStatus === "RESOLVED") return ["RESOLVED", "OPEN"];
  return ["IGNORED", "OPEN"];
};

function IncidentDetailDrawer({ incident, onClose, onUpdateIncident }) {
  const [selectedStatus, setSelectedStatus] = useState(incident.status || "Open");
  const [selectedNote, setSelectedNote] = useState(incident.note || "");
  const [saving, setSaving] = useState(false);
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState("");
  const [detections, setDetections] = useState([]);
  const [detectionsLoading, setDetectionsLoading] = useState(true);
  const [detectionsError, setDetectionsError] = useState("");

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  useEffect(() => {
    let active = true;

    getIncidentEvents(incident.id)
      .then((items) => {
        if (!active) return;
        setEvents(items);
      })
      .catch((error) => {
        if (!active) return;
        setEventsError(
          error?.response?.data?.message ||
            error?.message ||
            "Gagal memuat riwayat perubahan insiden.",
        );
      })
      .finally(() => {
        if (active) setEventsLoading(false);
      });

    getIncidentDetectionResults(incident.id)
      .then((items) => {
        if (!active) return;
        setDetections(items);
      })
      .catch((error) => {
        if (!active) return;
        setDetectionsError(
          error?.response?.data?.message ||
            error?.message ||
            "Gagal memuat detection result insiden.",
        );
      })
      .finally(() => {
        if (active) setDetectionsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [incident.id]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await onUpdateIncident?.({
        ...incident,
        status: selectedStatus,
        note: selectedNote.trim(),
      });
      if (saved) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside
        className="detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="incident-detail-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="detail-drawer-header">
          <div>
            <h2 id="incident-detail-title">{incident.title}</h2>
            <p>{incident.id}</p>
          </div>
          <button
            type="button"
            className="detail-close-button"
            onClick={onClose}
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
            <strong>{incident.priority}</strong>
          </div>
          <div>
            <span>Target</span>
            <strong>{incident.target || "—"}</strong>
          </div>
          <div>
            <span>Waktu Deteksi</span>
            <strong>{incident.created}</strong>
          </div>
        </div>

        <div className="detail-meta-block">
          <span>Deskripsi</span>
          <p>{incident.description || "Tidak ada deskripsi tambahan."}</p>
        </div>

        <div className="incident-timeline">
          <div className="incident-timeline-header">
            <span>Anomali Terkait Insiden</span>
            {!detectionsLoading && !detectionsError && <small>{detections.length} deteksi</small>}
          </div>

          {detectionsLoading && (
            <div className="incident-timeline-empty">Memuat hasil deteksi anomali...</div>
          )}

          {!detectionsLoading && detectionsError && (
            <div className="incident-timeline-empty error">{detectionsError}</div>
          )}

          {!detectionsLoading && !detectionsError && detections.length === 0 && (
            <div className="incident-timeline-empty">
              Belum ada hasil deteksi anomali yang terhubung ke insiden ini.
            </div>
          )}

          {!detectionsLoading && !detectionsError && detections.length > 0 && (
            <ul className="incident-anomaly-list">
              {detections.map((result) => (
                <li className="incident-anomaly-item" key={result.id}>
                  <div className="incident-anomaly-top">
                    <strong>
                      {result.modelName} {result.modelVersion}
                    </strong>
                    <span className="probe-type">
                      {result.isAnomaly ? "Anomali" : "Normal"}
                    </span>
                  </div>
                  <div className="incident-anomaly-meta">
                    <span>Skor {result.anomalyScore ?? "—"}</span>
                    <span>{formatEventTime(result.windowEnd || result.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="incident-timeline">
          <div className="incident-timeline-header">
            <span>Timeline Penanganan</span>
            {!eventsLoading && !eventsError && <small>{events.length} kejadian</small>}
          </div>

          {eventsLoading && (
            <div className="incident-timeline-empty">Memuat riwayat perubahan...</div>
          )}

          {!eventsLoading && eventsError && (
            <div className="incident-timeline-empty error">{eventsError}</div>
          )}

          {!eventsLoading && !eventsError && events.length === 0 && (
            <div className="incident-timeline-empty">
              Belum ada riwayat perubahan untuk insiden ini.
            </div>
          )}

          {!eventsLoading && !eventsError && events.length > 0 && (
            <ol className="incident-timeline-list">
              {events.map((event) => (
                <li className="incident-timeline-item" key={event.id}>
                  <span className="incident-timeline-dot" aria-hidden="true" />
                  <div className="incident-timeline-content">
                    <div className="incident-timeline-top">
                      <strong>{getEventLabel(event)}</strong>
                      <time dateTime={event.createdAt}>
                        {formatEventTime(event.createdAt)}
                      </time>
                    </div>

                    {event.eventType === "STATUS_CHANGED" && (
                      <p className="incident-timeline-change">
                        {titleCase(event.oldStatus || "—")}
                        <span aria-hidden="true">→</span>
                        {titleCase(event.newStatus || "—")}
                      </p>
                    )}

                    {event.eventType === "SEVERITY_CHANGED" && (
                      <p className="incident-timeline-change">
                        {event.oldSeverity || "—"}
                        <span aria-hidden="true">→</span>
                        {event.newSeverity || "—"}
                      </p>
                    )}

                    {event.note && (
                      <p className="incident-timeline-note">{event.note}</p>
                    )}

                    <span className="incident-timeline-actor">
                      Oleh {event.actor?.username || "Sistem"}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="detail-form">
          <label htmlFor="incident-status">
            Ubah Status / Tambah Penanganan
            <select
              id="incident-status"
              value={selectedStatus}
              onChange={(event) => setSelectedStatus(event.target.value)}
            >
              {getAvailableStatuses(incident.apiStatus).map((status) => (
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
          <button type="button" className="secondary-button" onClick={onClose}>
            Tutup
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Menyimpan..." : "Simpan Penanganan"}
          </button>
        </div>
      </aside>
    </div>
  );
}

export default IncidentDetailDrawer;
