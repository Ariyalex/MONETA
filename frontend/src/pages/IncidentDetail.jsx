import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowsClockwise,
  Brain,
  Clock,
  PencilSimple,
  X,
} from "@phosphor-icons/react";
import Pagination from "../components/Pagination";
import { getIncidentEvents } from "../services/incidentService";
import { getDetectionResultsPage } from "../services/detectionResultService";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DETECTION_PAGE_SIZE = 5;
const EVENT_PAGE_SIZE = 5;

const titleCase = (value = "") =>
  value.toLowerCase().replace(/(^|_)\w/g, (letter) => letter.replace("_", " ").toUpperCase());

const formatDate = (value) => {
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

function IncidentDetail({
  incidentId,
  incidents = [],
  onBack,
  onRefresh,
  onUpdateIncident,
  backLabel = "Kembali ke Incidents",
}) {
  const incident =
    incidents.find((item) => item.id === incidentId || item.title === incidentId) ||
    null;
  const apiIncidentId =
    incident?.id || (incidentId && UUID_RE.test(incidentId) ? incidentId : null);

  const [selectedStatus, setSelectedStatus] = useState(incident?.status || "Open");
  const [selectedNote, setSelectedNote] = useState("");
  const [handlingOpen, setHandlingOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState("");
  const [eventsPage, setEventsPage] = useState(1);

  const [detections, setDetections] = useState([]);
  const [detectionsLoading, setDetectionsLoading] = useState(
    () => Boolean(apiIncidentId && UUID_RE.test(apiIncidentId)),
  );
  const [detectionsError, setDetectionsError] = useState("");
  const [detectionPage, setDetectionPage] = useState(1);
  const [detectionPagination, setDetectionPagination] = useState({
    page: 1,
    limit: DETECTION_PAGE_SIZE,
    totalItems: 0,
    totalPages: 1,
  });

  useEffect(() => {
    if (!apiIncidentId) return undefined;

    let active = true;

    getIncidentEvents(apiIncidentId)
      .then((items) => {
        if (!active) return;
        setEvents(items);
        setEventsError("");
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

    return () => {
      active = false;
    };
  }, [apiIncidentId, reloadToken]);

  useEffect(() => {
    if (!apiIncidentId || !UUID_RE.test(apiIncidentId)) return undefined;

    let active = true;

    getDetectionResultsPage({ incidentId: apiIncidentId }, detectionPage, DETECTION_PAGE_SIZE)
      .then((result) => {
        if (!active) return;
        setDetections(result.items);
        setDetectionPagination(result.pagination);
        setDetectionsError("");
      })
      .catch((error) => {
        if (!active) return;
        setDetections([]);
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
  }, [apiIncidentId, detectionPage, reloadToken]);

  useEffect(() => {
    if (!handlingOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !saving) {
        setHandlingOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handlingOpen, saving]);

  const handleRefresh = () => {
    setEventsLoading(true);
    setEventsError("");
    setDetectionsLoading(true);
    setDetectionsError("");
    setReloadToken((count) => count + 1);
    onRefresh?.();
  };

  const handleDetectionPageChange = (nextPage) => {
    setDetectionPage(nextPage);
    setDetectionsLoading(true);
    setDetectionsError("");
  };

  const openHandlingDialog = () => {
    setSelectedStatus(incident?.status || "Open");
    setSelectedNote("");
    setHandlingOpen(true);
  };

  const closeHandlingDialog = () => {
    if (saving) return;
    setHandlingOpen(false);
  };

  const handleSave = async () => {
    if (saving || !incident) return;
    setSaving(true);
    try {
      const saved = await onUpdateIncident?.({
        ...incident,
        status: selectedStatus,
        note: selectedNote.trim(),
      });
      if (saved) {
        setHandlingOpen(false);
        setSelectedNote("");
        setEventsLoading(true);
        setDetectionsLoading(true);
        setReloadToken((count) => count + 1);
      }
    } finally {
      setSaving(false);
    }
  };

  if (!incident) {
    return (
      <div className="page-container">
        <button type="button" className="secondary-button back-button" onClick={onBack}>
          <ArrowLeft size={15} weight="regular" />
          {backLabel}
        </button>
        <section className="panel-surface">
          <div className="empty-table">
            Insiden tidak ditemukan. Mungkin data belum dimuat atau insiden sudah dihapus.
          </div>
        </section>
      </div>
    );
  }

  const priority = (incident.priority || "Medium").toLowerCase();
  const status = (incident.status || "Open").toLowerCase();
  const eventsTotalPages = Math.max(1, Math.ceil(events.length / EVENT_PAGE_SIZE));
  const safeEventsPage = Math.min(eventsPage, eventsTotalPages);
  const pagedEvents = events.slice(
    (safeEventsPage - 1) * EVENT_PAGE_SIZE,
    safeEventsPage * EVENT_PAGE_SIZE,
  );

  return (
    <div className="page-container">
      <button type="button" className="secondary-button back-button" onClick={onBack}>
        <ArrowLeft size={15} weight="regular" />
        {backLabel}
      </button>

      <div className="page-heading target-detail-heading">
        <div>
          <div className="target-detail-title">
            <h1>{incident.title}</h1>
            <span className={`severity-badge ${priority}`}>{incident.priority}</span>
            <span className={`incident-status-badge ${status}`}>{incident.status}</span>
          </div>
          <p>{incident.id}</p>
        </div>

        <div className="heading-actions">
          <button
            type="button"
            className="primary-button"
            onClick={openHandlingDialog}
          >
            <PencilSimple size={15} weight="regular" />
            Tangani Insiden
          </button>
          <button type="button" className="secondary-button" onClick={handleRefresh}>
            <ArrowsClockwise size={15} weight="regular" />
            Muat ulang
          </button>
        </div>
      </div>

      <div className="incident-detail-top">
        <section className="panel-surface target-detail-section incident-info-card">
          <div className="panel-header">
            <div>
              <h2>Informasi Insiden</h2>
              <p>Ringkasan insiden dan target yang terdampak.</p>
            </div>
          </div>

          <div className="detail-grid target-detail-grid">
            <div>
              <span>Status</span>
              <strong>{incident.status}</strong>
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
            <div>
              <span>Tipe Insiden</span>
              <strong>{incident.incidentType || "—"}</strong>
            </div>
            <div>
              <span>Terakhir Terlihat</span>
              <strong>{formatDate(incident.lastSeenAt)}</strong>
            </div>
          </div>

          <div className="detail-meta-block target-detail-meta">
            <span>Deskripsi</span>
            <p tabIndex={0} aria-label="Deskripsi insiden">
              {incident.description || "Tidak ada deskripsi tambahan."}
            </p>
          </div>
        </section>

        <section className="panel-surface target-detail-section incident-timeline-card">
          <div className="panel-header">
            <div>
              <h2>Timeline Penanganan</h2>
              <p>Riwayat perubahan status, prioritas, dan catatan insiden.</p>
            </div>
            <span className="source-chip">
              {eventsLoading ? "Memuat..." : `${events.length} kejadian`}
            </span>
          </div>

          <div className="incident-timeline target-detail-timeline">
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
                {pagedEvents.map((event) => (
                  <li className="incident-timeline-item" key={event.id}>
                    <span className="incident-timeline-dot" aria-hidden="true" />
                    <div className="incident-timeline-content">
                      <div className="incident-timeline-top">
                        <strong>{getEventLabel(event)}</strong>
                        <time dateTime={event.createdAt}>
                          {formatDate(event.createdAt)}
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

                      {event.note && <p className="incident-timeline-note">{event.note}</p>}

                      <span className="incident-timeline-actor">
                        Oleh {event.actor?.username || "Sistem"}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {!eventsLoading && !eventsError && events.length > EVENT_PAGE_SIZE && (
            <Pagination
              page={safeEventsPage}
              totalPages={eventsTotalPages}
              totalItems={events.length}
              pageSize={EVENT_PAGE_SIZE}
              onPageChange={setEventsPage}
              itemLabel="kejadian"
            />
          )}
        </section>
      </div>

      <section className="panel-surface target-detail-section">
        <div className="panel-header">
          <div>
            <h2>Detection Result</h2>
            <p>Hasil deteksi model yang terhubung dengan insiden ini.</p>
          </div>
          <span className="source-chip">
            {detectionsLoading
              ? "Memuat..."
              : `${detectionPagination.totalItems || detections.length} deteksi`}
          </span>
        </div>

        <div className="stream-list target-detail-list">
          {detectionsLoading && (
            <div className="empty-table">Memuat detection result insiden...</div>
          )}

          {!detectionsLoading && detectionsError && (
            <div className="empty-table">{detectionsError}</div>
          )}

          {!detectionsLoading &&
            !detectionsError &&
            detections.map((result) => (
              <article className="stream-item" key={result.id}>
                <div className={`stream-icon ${result.isAnomaly ? "high" : "low"}`}>
                  <Brain size={18} weight="regular" />
                </div>

                <div className="stream-content">
                  <div className="stream-top">
                    <div>
                      <span className="mono-sub">
                        {result.modelName} · {result.modelVersion}
                      </span>
                      <h3>
                        {result.isAnomaly
                          ? "Anomali Terdeteksi"
                          : "Hasil Deteksi Normal"}
                      </h3>
                    </div>
                    <span className={`severity-badge ${result.isAnomaly ? "high" : "low"}`}>
                      {result.isAnomaly ? "Anomali" : "Normal"}
                    </span>
                  </div>

                  <div className="stream-meta">
                    <span>
                      <Clock size={13} weight="regular" />
                      {formatDate(result.windowEnd || result.createdAt)}
                    </span>
                    <span>Skor {result.anomalyScore ?? "—"}</span>
                    {result.targetName && <span>{result.targetName}</span>}
                  </div>
                </div>
              </article>
            ))}

          {!detectionsLoading && !detectionsError && detections.length === 0 && (
            <div className="empty-table">
              Belum ada detection result yang terhubung ke insiden ini.
            </div>
          )}
        </div>

        {!detectionsLoading && !detectionsError && detectionPagination.totalItems > 0 && (
          <Pagination
            page={detectionPage}
            totalPages={detectionPagination.totalPages}
            totalItems={detectionPagination.totalItems}
            pageSize={detectionPagination.limit || DETECTION_PAGE_SIZE}
            onPageChange={handleDetectionPageChange}
            itemLabel="deteksi"
          />
        )}
      </section>

      {handlingOpen && (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={closeHandlingDialog}
        >
          <section
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="incident-handling-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="incident-handling-title">Penanganan Insiden</h2>
                <p>Perbarui status atau tambahkan catatan penanganan.</p>
              </div>
              <button
                type="button"
                className="detail-close-button"
                onClick={closeHandlingDialog}
                disabled={saving}
                aria-label="Tutup dialog penanganan"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            <div className="detail-form">
              <label htmlFor="incident-status">
                Ubah Status / Tambah Penanganan
                <select
                  id="incident-status"
                  value={selectedStatus}
                  onChange={(event) => setSelectedStatus(event.target.value)}
                >
                  {getAvailableStatuses(incident.apiStatus).map((statusOption) => (
                    <option key={statusOption} value={titleCase(statusOption)}>
                      {titleCase(statusOption)}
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

              <div className="detail-modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeHandlingDialog}
                  disabled={saving}
                >
                  Batal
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
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default IncidentDetail;
