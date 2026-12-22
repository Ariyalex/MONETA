import { useCallback, useEffect, useState } from "react";
import {
  ArrowsClockwise,
  Clock,
  DotsThree,
  Globe,
  HardDrives,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Pulse,
  ShieldCheck,
  Trash,
  X,
} from "@phosphor-icons/react";
import NetworkChart, { PhaseBreakdownPanel } from "../components/NetworkChart";

const RANGES = ["15m", "1h", "6h", "24h", "7d"];
const PROBE_FILTERS = ["All", "HTTPS", "HTTP", "ICMP", "TCP"];

function formatLatency(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(value >= 100 ? 1 : 2)} ms`;
}

function formatScrapeTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function NetworkTargets({
  targets = [],
  apiAvailable = true,
  targetSource = "backend",
  onAddTarget,
  onUpdateTarget,
  onDeleteTarget,
  onRefresh,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [probeFilter, setProbeFilter] = useState("All");
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState("");
  const [editForm, setEditForm] = useState({});
  const [chartRange, setChartRange] = useState("1h");
  const [chartTargetId, setChartTargetId] = useState("");
  const [compareMode, setCompareMode] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [sideHistory, setSideHistory] = useState({ phases: [], stats: null });

  const chartTarget =
    targets.find((target) => target.id === chartTargetId) ||
    targets.find((target) => target.isActive) ||
    targets[0] ||
    null;

  const normalizedStatus = (status) => status || "Unknown";

  const filteredTargets = targets.filter((target) => {
    const searchText = search.trim().toLowerCase();
    const matchesSearch =
      searchText === "" ||
      (target.name || "").toLowerCase().includes(searchText) ||
      (target.address || "").toLowerCase().includes(searchText) ||
      (target.description || "").toLowerCase().includes(searchText);

    const matchesStatus = statusFilter === "All" || normalizedStatus(target.status) === statusFilter;
    const matchesProbe = probeFilter === "All" || (target.probeType || target.type) === probeFilter;

    return matchesSearch && matchesProbe && matchesStatus;
  });

  const handleHistoryLoaded = useCallback((payload) => {
    setSideHistory({
      phases: payload?.phases || [],
      stats: payload?.stats || null,
    });
  }, []);

  const handleManualRefresh = () => {
    setRefreshTick((n) => n + 1);
    onRefresh?.();
  };

  const openDetail = (target) => {
    setSelectedTarget(target);
    setIsEditing(false);
    setConfirmDelete(false);
    setFormError("");
  };

  const closeDetail = () => {
    setSelectedTarget(null);
    setIsEditing(false);
    setConfirmDelete(false);
    setFormError("");
    setEditForm({});
  };

  const startEdit = () => {
    setFormError("");
    setConfirmDelete(false);
    setEditForm({
      name: selectedTarget.name || "",
      address: selectedTarget.address || selectedTarget.ipAddress || "",
      type: selectedTarget.type || selectedTarget.probeType || "",
      status: normalizedStatus(selectedTarget.status),
      description: selectedTarget.description || "",
      intervalSeconds: selectedTarget.intervalSeconds || 30,
      timeoutSeconds: selectedTarget.timeoutSeconds || 5,
    });
    setIsEditing(true);
  };

  const handleEditChange = (event) => {
    const { name, value } = event.target;
    setEditForm((previous) => ({
      ...previous,
      [name]: value,
    }));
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

    const updated = await onUpdateTarget(
      selectedTarget.id,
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
      closeDetail();
    } else {
      setFormError("Gagal menyimpan perubahan target ke API backend.");
    }
  };

  const executeDelete = async () => {
    setFormError("");
    const deleted = await onDeleteTarget(selectedTarget.id);
    if (deleted) {
      closeDetail();
    } else {
      setFormError("Gagal menghapus target dari API backend.");
    }
  };

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closeDetail();
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>Network Targets</h1>
          <p>
            Pantau latensi probe, riwayat ketersediaan, dan rincian fase jaringan untuk setiap endpoint.
          </p>
        </div>

        <div className="heading-actions">
          <button type="button" className="secondary-button" onClick={handleManualRefresh}>
            <ArrowsClockwise size={15} weight="regular" />
            Muat ulang
          </button>
          <button type="button" className="primary-button" onClick={onAddTarget} disabled={!apiAvailable} title={!apiAvailable ? "Endpoint CRUD target belum aktif di backend" : undefined}>
            <Plus size={15} weight="bold" />
            Tambah Target
          </button>
        </div>
      </div>

      {!apiAvailable && targets.length > 0 && (
        <div className="inline-notice" role="status">
          <Pulse size={16} weight="regular" />
          <span>
            Menampilkan target langsung dari <strong>Prometheus &amp; Blackbox Exporter</strong> karena endpoint CRUD <code>/api/monitoring-targets</code> belum aktif di <code>moneta-backend</code>.
          </span>
        </div>
      )}

      <section className="telemetry-workbench">
        <div className="panel-surface workbench-main">
          <div className="panel-header">
            <div>
              <h2>{compareMode ? "Perbandingan Latensi Target" : "Performa Probe Jaringan"}</h2>
              <p>
                {compareMode
                  ? `Menampilkan ${targets.length} endpoint aktif dari ${targetSource === "prometheus" ? "Prometheus" : "MONETA"}`
                  : chartTarget
                    ? `${chartTarget.name} (${chartTarget.probeType}) · ${chartTarget.address}`
                    : "Belum ada target aktif."}
              </p>
            </div>

            <div className="chart-toolbar">
              <div className="segmented-control" role="group" aria-label="Mode tampilan grafik">
                <button
                  type="button"
                  className={!compareMode ? "active" : ""}
                  onClick={() => setCompareMode(false)}
                >
                  Single
                </button>
                <button
                  type="button"
                  className={compareMode ? "active" : ""}
                  onClick={() => setCompareMode(true)}
                  disabled={targets.length < 2}
                >
                  Bandingkan
                </button>
              </div>

              {!compareMode && targets.length > 0 && (
                <select
                  className="chart-target-select"
                  aria-label="Pilih target untuk grafik"
                  value={chartTarget ? chartTarget.id : ""}
                  onChange={(event) => setChartTargetId(event.target.value)}
                >
                  {targets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.name} ({target.probeType}){target.isActive ? "" : " · paused"}
                    </option>
                  ))}
                </select>
              )}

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
            target={chartTarget}
            targets={targets}
            range={chartRange}
            compareMode={compareMode}
            refreshTick={refreshTick}
            onHistoryLoaded={handleHistoryLoaded}
          />
        </div>

        <aside className="panel-surface workbench-side">
          <PhaseBreakdownPanel
            target={chartTarget}
            range={chartRange}
            phases={sideHistory.phases}
            stats={sideHistory.stats}
            allTargets={targets}
            compareMode={compareMode}
          />
        </aside>
      </section>

      <section className="panel-surface target-panel">
        <div className="panel-header">
          <div>
            <h2>Endpoint Terdaftar</h2>
            <p>Klik salah satu baris untuk menampilkan grafik deret waktu dan rincian fase target tersebut.</p>
          </div>
          <span className="source-chip">
            {targetSource === "prometheus" ? "Prometheus Live" : "Backend API"}
          </span>
        </div>

        <div className="target-toolbar">
          <label className="target-search">
            <MagnifyingGlass size={15} weight="regular" />
            <input
              type="search"
              placeholder="Cari nama, domain, atau alamat IP..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="toolbar-filters">
            <div className="segmented-control" role="group" aria-label="Filter protokol">
              {PROBE_FILTERS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={probeFilter === item ? "active" : ""}
                  onClick={() => setProbeFilter(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="segmented-control" role="group" aria-label="Filter status">
              {["All", "Active", "Paused"].map((item) => (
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
        </div>

        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Target</th>
                <th>Protokol</th>
                <th>Status Probe</th>
                <th>Latensi Terakhir</th>
                <th>Interval</th>
                <th>Scrape Terakhir</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {filteredTargets.map((target) => {
                const status = normalizedStatus(target.status);
                const isSelected = !compareMode && chartTarget && chartTarget.id === target.id;
                const probeState =
                  target.probeSuccess === true
                    ? "up"
                    : target.probeSuccess === false
                      ? "down"
                      : status.toLowerCase();
                const probeLabel =
                  target.probeSuccess === true
                    ? "UP"
                    : target.probeSuccess === false
                      ? "DOWN"
                      : status;

                return (
                  <tr
                    key={target.id}
                    className={`target-row-clickable${isSelected ? " target-row-selected" : ""}`}
                    onClick={() => {
                      setCompareMode(false);
                      setChartTargetId(target.id);
                    }}
                  >
                    <td>
                      <div className="table-primary">
                        <div className="table-icon">
                          <Globe size={16} weight="regular" />
                        </div>
                        <div className="table-primary-text">
                          <strong title={target.name}>{target.name}</strong>
                          <span className="mono-sub" title={target.address || undefined}>
                            {target.address || "—"}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="probe-type">{target.type || target.probeType || "—"}</span>
                    </td>

                    <td>
                      <span className={`status-badge ${probeState}`}>
                        <span className="status-dot" />
                        {probeLabel}
                        {target.httpStatusCode != null && <small>{target.httpStatusCode}</small>}
                      </span>
                    </td>

                    <td>
                      <strong className="mono-val">{formatLatency(target.latestLatencyMs)}</strong>
                    </td>

                    <td className="mono-val">{target.intervalSeconds}s</td>
                    <td className="mono-val">{formatScrapeTime(target.lastScrape || target.createdAt)}</td>

                    <td>
                      <div className="data-actions">
                        <button
                          type="button"
                          className="table-action"
                          title="Detail target"
                          aria-label={`Lihat detail ${target.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openDetail(target);
                          }}
                        >
                          <DotsThree size={18} weight="bold" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredTargets.length === 0 && (
                <tr>
                  <td colSpan="7" className="empty-table">
                    Tidak ada target jaringan yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          Menampilkan {filteredTargets.length} dari {targets.length} target
        </div>
      </section>

      {selectedTarget && (
        <div className="drawer-overlay" onClick={closeDetail}>
          <aside
            className="detail-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="target-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-drawer-header">
              <div>
                <h2 id="target-drawer-title">
                  {isEditing ? "Ubah Target Jaringan" : selectedTarget.name}
                </h2>
                <p>
                  {isEditing
                    ? "Perbarui konfigurasi endpoint pemantauan."
                    : selectedTarget.address || "Detail konfigurasi endpoint"}
                </p>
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

            {formError && (
              <div className="inline-error" role="alert">
                {formError}
              </div>
            )}

            {isEditing ? (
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
                  <button type="submit" className="primary-button">
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="detail-grid">
                  <div>
                    <span>
                      <HardDrives size={14} weight="regular" /> Sumber Data
                    </span>
                    <strong>
                      {selectedTarget.source === "prometheus"
                        ? "Prometheus (file_sd)"
                        : "Backend PostgreSQL"}
                    </strong>
                  </div>

                  <div>
                    <span>
                      <Pulse size={14} weight="regular" /> Protokol
                    </span>
                    <strong>{selectedTarget.type || selectedTarget.probeType || "—"}</strong>
                  </div>

                  <div>
                    <span>
                      <Clock size={14} weight="regular" /> Interval / Timeout
                    </span>
                    <strong>
                      {selectedTarget.intervalSeconds}s / {selectedTarget.timeoutSeconds}s
                    </strong>
                  </div>

                  <div>
                    <span>
                      <ShieldCheck size={14} weight="regular" /> Latensi Terakhir
                    </span>
                    <strong>{formatLatency(selectedTarget.latestLatencyMs)}</strong>
                  </div>
                </div>

                <div className="detail-meta-block">
                  <span>Identitas Target</span>
                  <code>{selectedTarget.id}</code>
                  {selectedTarget.description && <p>{selectedTarget.description}</p>}
                </div>

                {selectedTarget.source === "prometheus" && !apiAvailable ? (
                  <div className="inline-notice">
                    <Pulse size={15} weight="regular" />
                    <span>
                      Target ini dikelola melalui berkas konfigurasi Prometheus (<code>monitoring/targets/</code>). Pengubahan via UI aktif saat API backend target tersedia.
                    </span>
                  </div>
                ) : confirmDelete ? (
                  <div className="inline-confirm">
                    <p>Hapus target "{selectedTarget.name}"?</p>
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
                      >
                        Ya, Hapus Target
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="detail-modal-actions">
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash size={15} weight="regular" />
                      Hapus
                    </button>

                    <button
                      type="button"
                      className="primary-button"
                      onClick={startEdit}
                    >
                      <PencilSimple size={15} weight="regular" />
                      Ubah Target
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export default NetworkTargets;
