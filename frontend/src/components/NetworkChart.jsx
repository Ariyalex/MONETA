import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getMonitoringHistory } from "../services/monitoringTargetService";
import { getPrometheusMultiTargetHistory } from "../services/prometheusService";

const SERIES_COLORS = ["#5B8DEF", "#3DA67A", "#D4983A", "#A58AF2", "#D65D6A"];

function formatMs(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(value >= 100 ? 1 : 2)} ms`;
}

function CustomSingleTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-time">{point.time}</div>
      <div className="chart-tooltip-row">
        <span>Latensi</span>
        <strong>{formatMs(point.latencyMs)}</strong>
      </div>
      <div className="chart-tooltip-row">
        <span>Status</span>
        <strong className={point.probeSuccess === 1 ? "text-nominal" : point.probeSuccess === 0 ? "text-critical" : ""}>
          {point.probeSuccess === 1 ? "UP" : point.probeSuccess === 0 ? "DOWN" : "N/A"}
        </strong>
      </div>
      {point.httpStatusCode != null && (
        <div className="chart-tooltip-row">
          <span>HTTP Status</span>
          <strong>{point.httpStatusCode}</strong>
        </div>
      )}
    </div>
  );
}

function CustomMultiTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-time">{label}</div>
      {payload.map((entry) => (
        <div className="chart-tooltip-row" key={entry.dataKey}>
          <span className="chart-tooltip-label">
            <i className="legend-swatch" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <strong>{formatMs(entry.value)}</strong>
        </div>
      ))}
    </div>
  );
}

function AvailabilityStrip({ points }) {
  if (!points || points.length === 0) return null;

  const maxSlots = 48;
  const step = Math.max(1, Math.ceil(points.length / maxSlots));
  const buckets = [];

  for (let i = 0; i < points.length; i += step) {
    const slice = points.slice(i, i + step);
    const hasDown = slice.some((item) => item.probeSuccess === 0);
    const hasUp = slice.some((item) => item.probeSuccess === 1);
    const status = hasDown ? "down" : hasUp ? "up" : "unknown";
    const first = slice[0];
    const last = slice[slice.length - 1];
    buckets.push({
      key: `${first.unix}-${i}`,
      status,
      title: `${first.time} – ${last.time} · ${status === "up" ? "Probe UP" : status === "down" ? "Probe DOWN" : "Tanpa sampel"}`,
    });
  }

  return (
    <div className="availability-strip-wrap">
      <div className="availability-strip-meta">
        <span>Linimasa ketersediaan probe</span>
        <span>
          {points[0]?.time} — {points[points.length - 1]?.time}
        </span>
      </div>
      <div className="availability-strip" role="img" aria-label="Linimasa status probe">
        {buckets.map((bucket) => (
          <span
            key={bucket.key}
            className={`availability-slot ${bucket.status}`}
            title={bucket.title}
          />
        ))}
      </div>
    </div>
  );
}

export function PhaseBreakdownPanel({ target, range, phases = [], stats = null, allTargets = [], compareMode = false }) {
  if (compareMode) {
    const comparisonRows = allTargets
      .filter((t) => typeof t.latestLatencyMs === "number")
      .map((t, index) => ({
        name: t.name,
        probeType: t.probeType,
        ms: t.latestLatencyMs,
        status: t.probeSuccess,
        color: SERIES_COLORS[index % SERIES_COLORS.length],
      }));

    return (
      <div className="workbench-side-inner">
        <div className="side-panel-head">
          <div>
            <h3>Latensi Terakhir per Target</h3>
            <p>Pembacaan instant probe terbaru dari Prometheus.</p>
          </div>
        </div>

        {comparisonRows.length > 0 ? (
          <>
            <div className="phase-chart-box">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={comparisonRows} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#202632" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#6A7487", fontSize: 10 }} tickFormatter={(v) => `${v}ms`} />
                  <YAxis type="category" dataKey="name" width={118} axisLine={false} tickLine={false} tick={{ fill: "#9CA6B8", fontSize: 11 }} />
                  <Tooltip formatter={(value) => [formatMs(value), "Latensi"]} contentStyle={{ backgroundColor: "#13171E", borderColor: "#2D3646", borderRadius: 6, fontSize: 12 }} />
                  <Bar dataKey="ms" radius={[0, 4, 4, 0]} barSize={16}>
                    {comparisonRows.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <ul className="phase-list">
              {comparisonRows.map((item) => (
                <li key={item.name}>
                  <span className="phase-name">
                    <i className="legend-swatch" style={{ backgroundColor: item.color }} />
                    {item.name}
                  </span>
                  <span className="phase-val">{formatMs(item.ms)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="side-empty">Belum ada metrik latensi instant untuk dibandingkan.</div>
        )}
      </div>
    );
  }

  return (
    <div className="workbench-side-inner">
      <div className="side-panel-head">
        <div>
          <h3>Breakdown Fase Probe</h3>
          <p>
            {target
              ? `${target.probeType} · rentang ${range.toUpperCase()}`
              : "Pilih target untuk melihat rincian fase."}
          </p>
        </div>
      </div>

      {phases.length > 0 ? (
        <>
          <div className="phase-chart-box">
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={phases} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#202632" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#6A7487", fontSize: 10 }} tickFormatter={(v) => `${v}ms`} />
                <YAxis type="category" dataKey="phase" width={114} axisLine={false} tickLine={false} tick={{ fill: "#9CA6B8", fontSize: 11 }} />
                <Tooltip formatter={(value) => [formatMs(value), "Durasi fase"]} contentStyle={{ backgroundColor: "#13171E", borderColor: "#2D3646", borderRadius: 6, fontSize: 12 }} />
                <Bar dataKey="ms" fill="#5B8DEF" radius={[0, 4, 4, 0]} barSize={15} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ul className="phase-list">
            {phases.map((item) => (
              <li key={item.key}>
                <span className="phase-name">{item.phase}</span>
                <span className="phase-val">{formatMs(item.ms)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="phase-summary-fallback">
          <p>
            {target?.probeType === "TCP"
              ? "Probe TCP hanya mencatat total waktu koneksi (`probe_duration_seconds`) tanpa sub-fase TLS atau ICMP."
              : "Data rincian fase belum tersedia untuk target ini pada rentang yang dipilih."}
          </p>
          {stats && (
            <ul className="phase-list">
              <li>
                <span className="phase-name">Minimum</span>
                <span className="phase-val">{formatMs(stats.minMs)}</span>
              </li>
              <li>
                <span className="phase-name">Median (P50)</span>
                <span className="phase-val">{formatMs(stats.p50Ms)}</span>
              </li>
              <li>
                <span className="phase-name">Persentil 95 (P95)</span>
                <span className="phase-val">{formatMs(stats.p95Ms)}</span>
              </li>
              <li>
                <span className="phase-name">Maksimum</span>
                <span className="phase-val">{formatMs(stats.maxMs)}</span>
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function NetworkChart({
  target,
  targets = [],
  range = "1h",
  compareMode = false,
  refreshTick = 0,
  compact = false,
  onHistoryLoaded,
}) {
  const [result, setResult] = useState(null);
  const requestKey = compareMode
    ? `compare:${targets.map((t) => t.id).join(",")}:${range}:${refreshTick}`
    : target
      ? `single:${target.id}:${range}:${refreshTick}`
      : "";

  useEffect(() => {
    let active = true;

    if (!requestKey) {
      return () => {
        active = false;
      };
    }

    const loader = compareMode
      ? getPrometheusMultiTargetHistory(targets, range)
      : getMonitoringHistory(target, range);

    loader
      .then((payload) => {
        if (!active) return;
        setResult({ key: requestKey, data: payload });
        onHistoryLoaded?.(payload);
      })
      .catch((requestError) => {
        if (!active) return;
        setResult({
          key: requestKey,
          error: requestError.response?.data?.message || requestError.message,
        });
      });

    return () => {
      active = false;
    };
  }, [requestKey, compareMode, target, targets, range, onHistoryLoaded]);

  if (!compareMode && !target) {
    return (
      <div className="network-chart chart-message">
        Belum ada target aktif untuk menampilkan grafik pemantauan.
      </div>
    );
  }

  if (result?.key !== requestKey) {
    return (
      <div className="network-chart chart-message">
        Memuat deret waktu dari Prometheus...
      </div>
    );
  }

  if (result.error) {
    return (
      <div className="network-chart chart-message" role="status">
        {result.error}
      </div>
    );
  }

  const payload = result.data;
  const stats = payload?.stats || {};

  if (compareMode) {
    const rows = payload?.rows || [];
    const series = payload?.series || [];

    if (rows.length === 0 || series.length === 0) {
      return (
        <div className="network-chart chart-message">
          Belum ada data probe untuk dibandingkan pada rentang {range.toUpperCase()}.
        </div>
      );
    }

    return (
      <div className="chart-stage">
        {!compact && (
          <div className="telemetry-strip">
            <div className="telemetry-stat">
              <span>Seri Aktif</span>
              <strong>{series.length}</strong>
            </div>
            <div className="telemetry-stat">
              <span>Rata-rata</span>
              <strong>{formatMs(stats.avgMs)}</strong>
            </div>
            <div className="telemetry-stat">
              <span>P95 Gabungan</span>
              <strong>{formatMs(stats.p95Ms)}</strong>
            </div>
            <div className="telemetry-stat">
              <span>Ketersediaan</span>
              <strong>{stats.uptimePct == null ? "—" : `${stats.uptimePct}%`}</strong>
            </div>
          </div>
        )}

        <div className="network-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 12, right: 12, left: -10, bottom: 4 }}>
              <CartesianGrid stroke="#202632" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="time"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6A7487", fontSize: 11 }}
                minTickGap={28}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#6A7487", fontSize: 11 }}
                tickFormatter={(value) => `${value} ms`}
                domain={[0, "auto"]}
              />
              <Tooltip content={<CustomMultiTooltip />} />
              {series.map((item, idx) => (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-legend-row">
          {series.map((item, idx) => (
            <div className="chart-legend-item" key={item.key}>
              <i className="legend-swatch" style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }} />
              <span>{item.name}</span>
              <small>{item.probeType}</small>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const points = payload?.points || [];
  if (points.length === 0) {
    return (
      <div className="network-chart chart-message">
        Belum ada sampel metrik pada rentang {range.toUpperCase()}.
      </div>
    );
  }

  return (
    <div className="chart-stage">
      {!compact && (
        <div className="telemetry-strip">
          <div className="telemetry-stat">
            <span>Rata-rata</span>
            <strong>{formatMs(stats.avgMs)}</strong>
          </div>
          <div className="telemetry-stat">
            <span>P95</span>
            <strong>{formatMs(stats.p95Ms)}</strong>
          </div>
          <div className="telemetry-stat">
            <span>Maksimum</span>
            <strong>{formatMs(stats.maxMs)}</strong>
          </div>
          <div className="telemetry-stat">
            <span>Ketersediaan</span>
            <strong>{stats.uptimePct == null ? "—" : `${stats.uptimePct}%`}</strong>
          </div>
        </div>
      )}

      <div className="network-chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 12, right: 12, left: -10, bottom: 4 }}>
            <defs>
              <linearGradient id="cobaltLatencyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5B8DEF" stopOpacity={0.24} />
                <stop offset="95%" stopColor="#5B8DEF" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#202632" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="time"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#6A7487", fontSize: 11 }}
              minTickGap={28}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#6A7487", fontSize: 11 }}
              tickFormatter={(value) => `${value} ms`}
              domain={[0, "auto"]}
            />
            <Tooltip content={<CustomSingleTooltip />} />
            {typeof stats.avgMs === "number" && (
              <ReferenceLine
                y={stats.avgMs}
                stroke="#4B576B"
                strokeDasharray="4 4"
                label={{
                  value: `avg ${stats.avgMs}ms`,
                  position: "insideTopRight",
                  fill: "#8A94A6",
                  fontSize: 10,
                }}
              />
            )}
            <Area
              type="monotone"
              dataKey="latencyMs"
              name="Latency"
              stroke="#5B8DEF"
              strokeWidth={2}
              fill="url(#cobaltLatencyFill)"
              activeDot={{ r: 4, fill: "#5B8DEF", stroke: "#0B0D10", strokeWidth: 2 }}
              connectNulls={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {!compact && <AvailabilityStrip points={points} />}
    </div>
  );
}

export default NetworkChart;
