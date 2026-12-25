import { useState } from "react";
import {
  ArrowsClockwise,
  DotsThree,
  Globe,
  MagnifyingGlass,
  Plus,
  Pulse,
} from "@phosphor-icons/react";
import Pagination from "../components/Pagination";

const PROBE_FILTERS = ["All", "HTTPS", "HTTP", "ICMP", "TCP"];
const PAGE_SIZE = 8;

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
  onRefresh,
  onViewTarget,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [probeFilter, setProbeFilter] = useState("All");
  const [page, setPage] = useState(1);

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

  const totalPages = Math.max(1, Math.ceil(filteredTargets.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedTargets = filteredTargets.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>Network Targets</h1>
          <p>
            Kelola endpoint pemantauan. Buka detail target untuk melihat insiden, hasil deteksi anomali, dan metrik probe.
          </p>
        </div>

        <div className="heading-actions">
          <button type="button" className="secondary-button" onClick={onRefresh}>
            <ArrowsClockwise size={15} weight="regular" />
            Muat ulang
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={onAddTarget}
            disabled={!apiAvailable}
            title={!apiAvailable ? "Endpoint CRUD target belum aktif di backend" : undefined}
          >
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

      <section className="panel-surface target-panel">
        <div className="panel-header">
          <div>
            <h2>Endpoint Terdaftar</h2>
            <p>Klik salah satu baris atau tombol detail untuk membuka halaman detail target.</p>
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
              aria-label="Cari target"
              placeholder="Cari nama, domain, atau alamat IP..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </label>

          <div className="toolbar-filters">
            <div className="segmented-control" role="group" aria-label="Filter protokol">
              {PROBE_FILTERS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={probeFilter === item ? "active" : ""}
                  onClick={() => {
                    setProbeFilter(item);
                    setPage(1);
                  }}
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
                  onClick={() => {
                    setStatusFilter(item);
                    setPage(1);
                  }}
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
              {pagedTargets.map((target) => {
                const status = normalizedStatus(target.status);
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
                    className="target-row-clickable"
                    onClick={() => onViewTarget?.(target)}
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
                          title="Lihat detail target"
                          aria-label={`Lihat detail ${target.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onViewTarget?.(target);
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

        <Pagination
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredTargets.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemLabel="target"
        />
      </section>
    </div>
  );
}

export default NetworkTargets;
