import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowsClockwise,
  Brain,
  Clock,
  Globe,
  HardDrives,
  PencilSimple,
  Pulse,
  ShieldCheck,
  Trash,
  Warning,
  X,
} from "@phosphor-icons/react";
import NetworkChart, { PhaseBreakdownPanel } from "../components/NetworkChart";
import Pagination from "../components/Pagination";
import { getMonitoringTargetById } from "../services/monitoringTargetService";
import { getDetectionResultsPage } from "../services/detectionResultService";
import { buildIncidentPath } from "../utils/routes";

const RANGES = ["15m", "1h", "6h", "24h", "7d"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DETECTION_PAGE_SIZE = 5;
const INCIDENT_PAGE_SIZE = 5;

function formatLatency(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(value >= 100 ? 1 : 2)} ms`;
}

function formatDateTime(value) {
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
}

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

function TargetDetail({
  targetId,
  targets = [],
  incidents = [],
  anomalies = [],
  apiAvailable = true,
  targetSource = "backend",
  onBack,
  onRefresh,
  onUpdateTarget,
  onDeleteTarget,
  onViewIncident,
}) {
  const baseTarget =
    targets.find((item) => item.id === targetId || item.name === targetId) || null;
  const apiTargetId =
    baseTarget?.id || (targetId && UUID_RE.test(targetId) ? targetId : null);

  const [detailTarget, setDetailTarget] = useState(null);
  const [detailLoading, setDetailLoading] = useState(
    () => Boolean(apiTargetId && UUID_RE.test(apiTargetId)),
  );
  const [detailError, setDetailError] = useState("");
  const [detectionResults, setDetectionResults] = useState(null);
  const [detectionsLoading, setDetectionsLoading] = useState(
    () => Boolean(apiTargetId && UUID_RE.test(apiTargetId)),
  );
  const [detectionsError, setDetectionsError] = useState("");
  const [detectionPage, setDetectionPage] = useState(1);
  const [detectionPagination, setDetectionPagination] = useState({
    page: 1,
    limit: DETECTION_PAGE_SIZE,
    totalItems: 0,
    totalPages: 1,
  });
  const [incidentPage, setIncidentPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [chartRange, setChartRange] = useState("1h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [sideHistory, setSideHistory] = useState({ phases: [], stats: null });
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState("");
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);

  const target = baseTarget
    ? { ...baseTarget, ...(detailTarget || {}) }
    : detailTarget;

  useEffect(() => {
    if (!apiTargetId || !UUID_RE.test(apiTargetId)) return undefined;

    let active = true;
    getMonitoringTargetById(apiTargetId)
      .then((result) => {
        if (!active) return;
        setDetailTarget(result);
        setDetailError("");
      })
      .catch((error) => {
        if (!active) return;
        setDetailError(
          error?.response?.data?.message ||
            error?.message ||
            "Gagal memuat detail target dari API.",
        );
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [apiTargetId, reloadToken]);

  useEffect(() => {
    if (!apiTargetId || !UUID_RE.test(apiTargetId)) return undefined;

    let active = true;
    getDetectionResultsPage({ targetId: apiTargetId }, detectionPage, DETECTION_PAGE_SIZE)
      .then((result) => {
        if (!active) return;
        setDetectionResults(result.items);
        setDetectionPagination(result.pagination);
        setDetectionsError("");
      })
      .catch((error) => {
        if (!active) return;
        setDetectionResults(null);
        setDetectionsError(
          error?.response?.data?.message ||
            error?.message ||
            "Gagal memuat detection result target dari API.",
        );
      })
      .finally(() => {
        if (active) setDetectionsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [apiTargetId, detectionPage, reloadToken]);

  const handleDetectionPageChange = (nextPage) => {
    setDetectionPage(nextPage);
    setDetectionsLoading(true);
    setDetectionsError("");
  };

  const handleHistoryLoaded = useCallback((payload) => {
    setSideHistory({
      phases: payload?.phases || [],
      stats: payload?.stats || null,
    });
  }, []);

  const handleRefresh = () => {
    setRefreshTick((count) => count + 1);
    setDetailLoading(true);
    setDetailError("");
    setDetectionsLoading(true);
    setDetectionsError("");
    setReloadToken((count) => count + 1);
    onRefresh?.();
  };

  const targetIds = new Set([target?.id, baseTarget?.id].filter(Boolean));

  const targetIncidents = incidents
    .filter((incident) => {
      const incidentTargetId = incident.targetId || incident.target?.id;
      if (incidentTargetId) return targetIds.has(incidentTargetId);

      const names = [
        incident.targetName,
        typeof incident.target === "string" ? incident.target : incident.target?.name,
      ].filter(Boolean);
      const addresses = [
        incident.targetAddress,
        incident.target?.address,
      ].filter(Boolean);

      return (
        (target?.name && names.includes(target.name)) ||
        (target?.address && addresses.includes(target.address))
      );
    })
    .map((incident) => ({
      ...incident,
      priority: normalizePriority(incident),
      status: incident.status || "Open",
      created: incident.created || formatDateTime(incident.firstSeenAt || incident.createdAt),
    }));

  const incidentTotalPages = Math.max(1, Math.ceil(targetIncidents.length / INCIDENT_PAGE_SIZE));
  const safeIncidentPage = Math.min(incidentPage, incidentTotalPages);
  const pagedIncidents = targetIncidents.slice(
    (safeIncidentPage - 1) * INCIDENT_PAGE_SIZE,
    safeIncidentPage * INCIDENT_PAGE_SIZE,
  );

  const fallbackDetections = anomalies
    .filter((anomaly) => {
      const anomalyTargetId = anomaly.targetId || anomaly.target?.id;
      if (anomalyTargetId) return targetIds.has(anomalyTargetId);

      const names = [
        anomaly.targetName,
        typeof anomaly.target === "string" ? anomaly.target : anomaly.target?.name,
      ].filter(Boolean);
      const addresses = [
        anomaly.targetAddress,
        anomaly.target?.address,
      ].filter(Boolean);

      return (
        (target?.name && names.includes(target.name)) ||
        (target?.address && addresses.includes(target.address))
      );
    })
    .map((anomaly) => ({
      ...anomaly,
      isAnomaly: anomaly.isAnomaly ?? true,
      windowEnd: anomaly.windowEnd || anomaly.createdAt,
    }));

  const fallbackTotalPages = Math.max(1, Math.ceil(fallbackDetections.length / DETECTION_PAGE_SIZE));
  const safeFallbackPage = Math.min(detectionPage, fallbackTotalPages);
  const fallbackPageItems = fallbackDetections.slice(
    (safeFallbackPage - 1) * DETECTION_PAGE_SIZE,
    safeFallbackPage * DETECTION_PAGE_SIZE,
  );

  const usingApiDetections = detectionResults !== null;
  const detectionItems = usingApiDetections ? detectionResults : fallbackPageItems;
  const detectionTotalItems = usingApiDetections
    ? detectionPagination.totalItems
    : fallbackDetections.length;
  const detectionTotalPages = usingApiDetections
    ? detectionPagination.totalPages
    : fallbackTotalPages;
  const detectionCurrentPage = usingApiDetections ? detectionPage : safeFallbackPage;
  const detectionPageSize = usingApiDetections
    ? detectionPagination.limit || DETECTION_PAGE_SIZE
    : DETECTION_PAGE_SIZE;

  const startEdit = () => {
    setFormError("");
    setConfirmDelete(false);
    setEditForm({
      name: target.name || "",
      address: target.address || target.ipAddress || "",
      type: target.type || target.probeType || "HTTP",
      status: target.isActive === false || target.status === "Paused" ? "Paused" : "Active",
      description: target.description || "",
      intervalSeconds: target.intervalSeconds || 30,
      timeoutSeconds: target.timeoutSeconds || 5,
    });
    setIsEditing(true);
  };

  const handleEditChange = (event) => {
    const { name, value } = event.target;
    setEditForm((previous) => ({ ...previous, [name]: value }));
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    setFormError("");

    if (!editForm.name.trim()) {
      setFormError("Nama target wajib diisi.");
      return;
    }
    if (!editForm.address.trim()) {
      setFormError("Alamat target wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const updated = await onUpdateTarget?.(
        target.id,
        {
          name: editForm.name.trim(),
          address: editForm.address.trim(),
          description: editForm.description.trim(),
          probeType: editForm.type,
          intervalSeconds: Number(editForm.intervalSeconds),
          timeoutSeconds: Number(editForm.timeoutSeconds),
        },
        editForm.status === "Active",
      );

      if (updated) {
        setIsEditing(false);
        setDetailLoading(true);
        setDetectionsLoading(true);
        setReloadToken((count) => count + 1);
      } else {
        setFormError("Gagal menyimpan perubahan target ke API backend.");
      }
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async () => {
    setFormError("");
    setSaving(true);
    try {
      const deleted = await onDeleteTarget?.(target.id);
      if (deleted) {
        onBack?.();
      } else {
        setFormError("Gagal menghapus target dari API backend.");
      }
    } finally {
      setSaving(false);
    }
  };

  if (!target && detailLoading) {
    return (
      <div className="page-container">
        <div className="loading-skeleton-stack" role="status" aria-label="Memuat detail target">
          <div className="skeleton-bar skeleton-title" />
          <div className="skeleton-bar skeleton-panel" />
        </div>
      </div>
    );
  }

  if (!target) {
    return (
      <div className="page-container">
        <button type="button" className="secondary-button back-button" onClick={onBack}>
          <ArrowLeft size={15} weight="regular" />
          Kembali ke Network Targets
        </button>
        <section className="panel-surface">
          <div className="empty-table">
            Target tidak ditemukan. Mungkin target sudah dihapus atau data belum dimuat.
          </div>
        </section>
      </div>
    );
  }

  const probeType = target.type || target.probeType || "—";
  const isActive = target.isActive !== false && target.status !== "Paused";
  const canManage = !(target.source === "prometheus" && !apiAvailable);

  return (
    <div className="page-container">
      <button type="button" className="secondary-button back-button" onClick={onBack}>
        <ArrowLeft size={15} weight="regular" />
        Kembali ke Network Targets
      </button>

      <div className="page-heading target-detail-heading">
        <div>
          <div className="target-detail-title">
            <h1>{target.name}</h1>
            <span className={`status-badge ${isActive ? "active" : "down"}`}>
              <span className="status-dot" />
              {isActive ? "Active" : "Paused"}
            </span>
          </div>
          <p>
            {target.address || "—"} · {probeType} · Interval {target.intervalSeconds ?? "—"}s
          </p>
        </div>

        <div className="heading-actions">
          <button type="button" className="secondary-button" onClick={handleRefresh}>
            <ArrowsClockwise size={15} weight="regular" />
            Muat ulang
          </button>
          {canManage && (
            <>
              <button type="button" className="secondary-button" onClick={startEdit}>
                <PencilSimple size={15} weight="regular" />
                Ubah Target
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  setFormError("");
                  setConfirmDelete(true);
                }}
              >
                <Trash size={15} weight="regular" />
                Hapus
              </button>
            </>
          )}
        </div>
      </div>

      {detailError && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>{detailError} Menampilkan data target dari daftar yang tersedia.</span>
        </div>
      )}

      {target.source === "prometheus" && !apiAvailable && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>
            Target ini dikelola melalui berkas konfigurasi Prometheus (<code>monitoring/targets/</code>). Pengubahan via UI aktif saat API backend target tersedia.
          </span>
        </div>
      )}

      <section className="panel-surface target-detail-section">
        <div className="panel-header">
          <div>
            <h2>Informasi Target</h2>
            <p>Konfigurasi endpoint, status pemantauan, dan identitas target.</p>
          </div>
          <span className="source-chip">
            {target.source === "prometheus" || targetSource === "prometheus"
              ? "Prometheus Live"
              : "Backend API"}
          </span>
        </div>

        <div className="detail-grid target-detail-grid">
          <div>
            <span>
              <HardDrives size={14} weight="regular" /> Sumber Data
            </span>
            <strong>
              {target.source === "prometheus" ? "Prometheus (file_sd)" : "Backend PostgreSQL"}
            </strong>
          </div>
          <div>
            <span>
              <Globe size={14} weight="regular" /> Protokol Probe
            </span>
            <strong>{probeType}</strong>
          </div>
          <div>
            <span>
              <Clock size={14} weight="regular" /> Interval / Timeout
            </span>
            <strong>
              {target.intervalSeconds ?? "—"}s / {target.timeoutSeconds ?? "—"}s
            </strong>
          </div>
          <div>
            <span>
              <ShieldCheck size={14} weight="regular" /> Latensi Terakhir
            </span>
            <strong>{formatLatency(target.latestLatencyMs)}</strong>
          </div>
          <div>
            <span>Pembuat</span>
            <strong>{target.creator?.username || "—"}</strong>
          </div>
          <div>
            <span>Dibuat Pada</span>
            <strong>{formatDateTime(target.createdAt)}</strong>
          </div>
        </div>

        <div className="detail-meta-block target-detail-meta">
          <span>Identitas &amp; Deskripsi</span>
          <code>{target.id}</code>
          <p>{target.description || "Tidak ada deskripsi tambahan untuk target ini."}</p>
        </div>
      </section>

      <section className="telemetry-workbench target-detail-metrics">
        <div className="panel-surface workbench-main">
          <div className="panel-header">
            <div>
              <h2>Metrik Probe</h2>
              <p>
                {target.name} ({probeType}) · {target.address}
              </p>
            </div>

            <div className="chart-toolbar">
              <div className="segmented-control" role="group" aria-label="Rentang waktu grafik">
                {RANGES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={chartRange === item ? "active" : ""}
                    onClick={() => setChartRange(item)}
                  >
                    {item.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <NetworkChart
            target={target}
            range={chartRange}
            refreshTick={refreshTick}
            onHistoryLoaded={handleHistoryLoaded}
          />
        </div>

        <aside className="panel-surface workbench-side">
          <PhaseBreakdownPanel
            target={target}
            range={chartRange}
            phases={sideHistory.phases}
            stats={sideHistory.stats}
          />
        </aside>
      </section>

      <section className="panel-surface target-detail-section">
        <div className="panel-header">
          <div>
            <h2>Insiden Target</h2>
            <p>Insiden yang dialami oleh {target.name}.</p>
          </div>
          <span className="source-chip">{targetIncidents.length} insiden</span>
        </div>

        <div className="stream-list target-detail-list">
          {pagedIncidents.map((incident) => (
            <a
              className="stream-item stream-item-link"
              key={incident.id}
              href={buildIncidentPath(incident, target)}
              onClick={(event) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                onViewIncident?.(incident);
              }}
            >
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
                  <span>{incident.created}</span>
                </div>
              </div>
            </a>
          ))}

          {targetIncidents.length === 0 && (
            <div className="empty-table">Belum ada insiden yang tercatat untuk target ini.</div>
          )}
        </div>

        {targetIncidents.length > INCIDENT_PAGE_SIZE && (
          <Pagination
            page={safeIncidentPage}
            totalPages={incidentTotalPages}
            totalItems={targetIncidents.length}
            pageSize={INCIDENT_PAGE_SIZE}
            onPageChange={setIncidentPage}
            itemLabel="insiden"
          />
        )}
      </section>

      <section className="panel-surface target-detail-section">
        <div className="panel-header">
          <div>
            <h2>Detection Result</h2>
            <p>Seluruh hasil deteksi model untuk target ini, baik anomali maupun normal.</p>
          </div>
          <span className="source-chip">
            {detectionsLoading ? "Memuat..." : `${detectionTotalItems} deteksi`}
          </span>
        </div>

        <div className="stream-list target-detail-list">
          {detectionsLoading && (
            <div className="empty-table">Memuat detection result target...</div>
          )}

          {!detectionsLoading && detectionsError && (
            <div className="empty-table">{detectionsError}</div>
          )}

          {!detectionsLoading &&
            !detectionsError &&
            detectionItems.map((result) => (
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
                        {result.incident?.title || `${result.modelName} detection`}
                      </h3>
                    </div>
                    <span className={`severity-badge ${result.isAnomaly ? "high" : "low"}`}>
                      {result.isAnomaly ? "Anomali" : "Normal"}
                    </span>
                  </div>

                  <div className="stream-meta">
                    <span>
                      <Clock size={13} weight="regular" />
                      {formatDateTime(result.windowEnd || result.createdAt)}
                    </span>
                    <span>Skor {result.anomalyScore ?? "—"}</span>
                    {result.incident && (
                      <span className="probe-type">
                        {result.incident.incidentType} · {result.incident.status}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}

          {!detectionsLoading && !detectionsError && detectionItems.length === 0 && (
            <div className="empty-table">Belum ada detection result untuk target ini.</div>
          )}
        </div>

        {!detectionsLoading && !detectionsError && detectionTotalItems > 0 && (
          <Pagination
            page={detectionCurrentPage}
            totalPages={detectionTotalPages}
            totalItems={detectionTotalItems}
            pageSize={detectionPageSize}
            onPageChange={handleDetectionPageChange}
            itemLabel="deteksi"
          />
        )}
      </section>

      {isEditing && (
        <div className="drawer-overlay" onClick={() => setIsEditing(false)}>
          <aside
            className="detail-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="target-edit-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="target-edit-title">Ubah Target Jaringan</h2>
                <p>Perbarui konfigurasi endpoint pemantauan.</p>
              </div>
              <button
                type="button"
                className="detail-close-button"
                onClick={() => setIsEditing(false)}
                aria-label="Tutup panel"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            {formError && (
              <div className="inline-error" role="alert">
                {formError}
              </div>
            )}

            <form className="detail-form" onSubmit={saveEdit}>
              <label>
                Nama Target
                <input
                  type="text"
                  name="name"
                  value={editForm.name}
                  onChange={handleEditChange}
                  required
                />
              </label>

              <label>
                Alamat / Domain
                <input
                  type="text"
                  name="address"
                  value={editForm.address}
                  onChange={handleEditChange}
                  required
                />
              </label>

              <label>
                Deskripsi
                <input
                  type="text"
                  name="description"
                  value={editForm.description}
                  onChange={handleEditChange}
                />
              </label>

              <div className="detail-form-grid">
                <label>
                  Protokol Probe
                  <select name="type" value={editForm.type} onChange={handleEditChange}>
                    <option value="HTTP">HTTP</option>
                    <option value="HTTPS">HTTPS</option>
                    <option value="ICMP">ICMP</option>
                    <option value="TCP">TCP</option>
                  </select>
                </label>

                <label>
                  Status
                  <select name="status" value={editForm.status} onChange={handleEditChange}>
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                  </select>
                </label>
              </div>

              <div className="detail-form-grid">
                <label>
                  Interval (detik)
                  <input
                    type="number"
                    name="intervalSeconds"
                    min="15"
                    max="300"
                    value={editForm.intervalSeconds}
                    onChange={handleEditChange}
                    required
                  />
                </label>
                <label>
                  Timeout (detik)
                  <input
                    type="number"
                    name="timeoutSeconds"
                    min="1"
                    max="10"
                    value={editForm.timeoutSeconds}
                    onChange={handleEditChange}
                    required
                  />
                </label>
              </div>

              <div className="detail-modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setIsEditing(false);
                    setFormError("");
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {confirmDelete && (
        <div className="drawer-overlay" onClick={() => setConfirmDelete(false)}>
          <aside
            className="detail-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="target-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="target-delete-title">Hapus Target</h2>
                <p>{target.name}</p>
              </div>
              <button
                type="button"
                className="detail-close-button"
                onClick={() => setConfirmDelete(false)}
                aria-label="Tutup panel"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            {formError && (
              <div className="inline-error" role="alert">
                {formError}
              </div>
            )}

            <div className="inline-confirm">
              <p>Hapus target &quot;{target.name}&quot;? Tindakan ini tidak dapat dibatalkan.</p>
              <div className="inline-confirm-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setConfirmDelete(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={executeDelete}
                  disabled={saving}
                >
                  {saving ? "Menghapus..." : "Ya, Hapus Target"}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default TargetDetail;
