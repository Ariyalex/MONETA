import axios from "axios";

const promApi = axios.create({
  baseURL: "/prom/api/v1",
  timeout: 10000,
});

export const RANGE_CONFIG = {
  "15m": { durationMs: 15 * 60 * 1000, step: "15s", label: "15m" },
  "1h": { durationMs: 60 * 60 * 1000, step: "15s", label: "1h" },
  "6h": { durationMs: 6 * 60 * 60 * 1000, step: "60s", label: "6h" },
  "24h": { durationMs: 24 * 60 * 60 * 1000, step: "300s", label: "24h" },
  "7d": { durationMs: 7 * 24 * 60 * 60 * 1000, step: "1800s", label: "7d" },
};

const JOB_BY_PROBE = {
  HTTP: "blackbox-http",
  HTTPS: "blackbox-http",
  ICMP: "blackbox-icmp",
  TCP: "blackbox-tcp",
};

const PROBE_BY_JOB = {
  "blackbox-http": "HTTPS",
  "blackbox-icmp": "ICMP",
  "blackbox-tcp": "TCP",
};

function escapePromValue(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
}

function parseScrapeIntervalSeconds(rawInterval) {
  if (!rawInterval) return 15;
  const match = String(rawInterval).match(/^(\d+)([smhd])$/);
  if (!match) return 15;
  const num = Number(match[1]);
  const unit = match[2];
  if (unit === "m") return num * 60;
  if (unit === "h") return num * 3600;
  if (unit === "d") return num * 86400;
  return num;
}

function toFiniteNumber(raw) {
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function percentile(sortedValues, pct) {
  if (sortedValues.length === 0) return null;
  const idx = Math.ceil((pct / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(sortedValues.length - 1, idx))];
}

export function computeSeriesStats(points) {
  const latencies = points
    .map((pt) => pt.latencyMs)
    .filter((v) => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);

  const statuses = points
    .map((pt) => pt.probeSuccess)
    .filter((v) => v === 0 || v === 1);

  const upSamples = statuses.filter((v) => v === 1).length;
  const downSamples = statuses.filter((v) => v === 0).length;

  const avgMs =
    latencies.length > 0
      ? Number((latencies.reduce((sum, v) => sum + v, 0) / latencies.length).toFixed(2))
      : null;

  return {
    sampleCount: points.length,
    avgMs,
    p50Ms: latencies.length > 0 ? Number(percentile(latencies, 50).toFixed(2)) : null,
    p95Ms: latencies.length > 0 ? Number(percentile(latencies, 95).toFixed(2)) : null,
    minMs: latencies.length > 0 ? Number(latencies[0].toFixed(2)) : null,
    maxMs: latencies.length > 0 ? Number(latencies[latencies.length - 1].toFixed(2)) : null,
    uptimePct:
      statuses.length > 0 ? Number(((upSamples / statuses.length) * 100).toFixed(2)) : null,
    upSamples,
    downSamples,
  };
}

async function queryInstant(expr) {
  const response = await promApi.get("/query", { params: { query: expr } });
  return response.data?.data?.result || [];
}

async function queryRange(expr, startSec, endSec, step) {
  const response = await promApi.get("/query_range", {
    params: {
      query: expr,
      start: startSec,
      end: endSec,
      step,
    },
  });
  return response.data?.data?.result || [];
}

function buildSelector(target) {
  if (target?.job && target?.instance) {
    return `{job="${escapePromValue(target.job)}",instance="${escapePromValue(target.instance)}"}`;
  }
  if (target?.id && target?.source !== "prometheus") {
    return `{target_id="${escapePromValue(target.id)}"}`;
  }
  const job = JOB_BY_PROBE[target?.probeType || target?.type] || "";
  const instance = target?.address || target?.instance || "";
  if (job && instance) {
    return `{job="${escapePromValue(job)}",instance="${escapePromValue(instance)}"}`;
  }
  if (instance) {
    return `{instance="${escapePromValue(instance)}"}`;
  }
  return '{job=~"blackbox-http|blackbox-icmp|blackbox-tcp"}';
}

export async function getPrometheusTargets() {
  const [targetsRes, successSamples, durationSamples, statusSamples] = await Promise.all([
    promApi.get("/targets", { params: { state: "active" } }),
    queryInstant('probe_success{job=~"blackbox-.*"}'),
    queryInstant('probe_duration_seconds{job=~"blackbox-.*"}'),
    queryInstant('probe_http_status_code{job=~"blackbox-.*"}'),
  ]);

  const activeTargets = (targetsRes.data?.data?.activeTargets || []).filter((item) =>
    String(item.labels?.job || "").startsWith("blackbox-"),
  );

  const byKey = (samples) => {
    const map = new Map();
    for (const s of samples) {
      const key = `${s.metric?.job || ""}|${s.metric?.instance || ""}`;
      map.set(key, s);
    }
    return map;
  };

  const successMap = byKey(successSamples);
  const durationMap = byKey(durationSamples);
  const statusMap = byKey(statusSamples);

  return activeTargets.map((item, idx) => {
    const labels = item.labels || {};
    const job = labels.job || "blackbox-http";
    const instance = labels.instance || item.discoveredLabels?.__address__ || "";
    const key = `${job}|${instance}`;
    const successSample = successMap.get(key);
    const durationSample = durationMap.get(key);
    const statusSample = statusMap.get(key);

    const probeSuccessRaw = toFiniteNumber(successSample?.value?.[1]);
    const durationSec = toFiniteNumber(durationSample?.value?.[1]);
    const httpCode = toFiniteNumber(statusSample?.value?.[1]);

    const probeType =
      job === "blackbox-http" && instance.startsWith("http://")
        ? "HTTP"
        : PROBE_BY_JOB[job] || "HTTP";

    return {
      id: labels.target_id ? `prom-${job}-${labels.target_id}` : `prom-${job}-${idx + 1}`,
      targetIdLabel: labels.target_id || null,
      name: labels.name || instance || job,
      address: instance,
      description: labels.service ? `Service: ${labels.service}` : `Prometheus job ${job}`,
      probeType,
      type: probeType,
      status: "Active",
      isActive: true,
      intervalSeconds: parseScrapeIntervalSeconds(item.scrapeInterval),
      timeoutSeconds: 10,
      createdAt: item.lastScrape || null,
      source: "prometheus",
      job,
      instance,
      health: item.health || "unknown",
      lastScrape: item.lastScrape || null,
      lastError: item.lastError || "",
      probeSuccess: probeSuccessRaw === null ? null : probeSuccessRaw === 1,
      latestLatencyMs: durationSec !== null ? Number((durationSec * 1000).toFixed(2)) : null,
      httpStatusCode: httpCode,
    };
  });
}

export async function enrichTargetsWithPrometheus(dbTargets) {
  if (!Array.isArray(dbTargets) || dbTargets.length === 0) return dbTargets;
  try {
    const [successSamples, durationSamples, statusSamples] = await Promise.all([
      queryInstant('probe_success{job=~"blackbox-.*"}'),
      queryInstant('probe_duration_seconds{job=~"blackbox-.*"}'),
      queryInstant('probe_http_status_code{job=~"blackbox-.*"}'),
    ]);

    const buildLookup = (samples) => {
      const byId = new Map();
      const byInstance = new Map();
      for (const s of samples) {
        if (s.metric?.target_id) byId.set(s.metric.target_id, s);
        if (s.metric?.instance) byInstance.set(s.metric.instance, s);
      }
      return { byId, byInstance };
    };

    const successLookup = buildLookup(successSamples);
    const durationLookup = buildLookup(durationSamples);
    const statusLookup = buildLookup(statusSamples);

    return dbTargets.map((target) => {
      const sSample =
        successLookup.byId.get(target.id) || successLookup.byInstance.get(target.address);
      const dSample =
        durationLookup.byId.get(target.id) || durationLookup.byInstance.get(target.address);
      const cSample =
        statusLookup.byId.get(target.id) || statusLookup.byInstance.get(target.address);

      const probeSuccessRaw = toFiniteNumber(sSample?.value?.[1]);
      const durationSec = toFiniteNumber(dSample?.value?.[1]);
      const httpCode = toFiniteNumber(cSample?.value?.[1]);

      return {
        ...target,
        source: "backend",
        job: dSample?.metric?.job || sSample?.metric?.job || JOB_BY_PROBE[target.probeType],
        instance: dSample?.metric?.instance || sSample?.metric?.instance || target.address,
        probeSuccess: probeSuccessRaw === null ? null : probeSuccessRaw === 1,
        latestLatencyMs: durationSec !== null ? Number((durationSec * 1000).toFixed(2)) : null,
        httpStatusCode: httpCode,
        lastScrape: dSample?.value?.[0] ? new Date(dSample.value[0] * 1000).toISOString() : null,
      };
    });
  } catch {
    return dbTargets;
  }
}

export async function getPrometheusTargetHistory(target, range = "1h") {
  const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1h"];
  const endSec = Math.floor(Date.now() / 1000);
  const startSec = Math.floor((Date.now() - cfg.durationMs) / 1000);

  let selector = buildSelector(target);
  let [durationSeries, successSeries, statusSeries] = await Promise.all([
    queryRange(`probe_duration_seconds${selector}`, startSec, endSec, cfg.step),
    queryRange(`probe_success${selector}`, startSec, endSec, cfg.step),
    queryRange(`probe_http_status_code${selector}`, startSec, endSec, cfg.step),
  ]);

  if (durationSeries.length === 0 && target?.address) {
    const job = JOB_BY_PROBE[target.probeType || target.type];
    selector = job
      ? `{job="${escapePromValue(job)}",instance="${escapePromValue(target.address)}"}`
      : `{instance="${escapePromValue(target.address)}"}`;
    [durationSeries, successSeries, statusSeries] = await Promise.all([
      queryRange(`probe_duration_seconds${selector}`, startSec, endSec, cfg.step),
      queryRange(`probe_success${selector}`, startSec, endSec, cfg.step),
      queryRange(`probe_http_status_code${selector}`, startSec, endSec, cfg.step),
    ]);
  }

  const probeType = target?.probeType || target?.type || "HTTP";
  const isHttp = probeType === "HTTP" || probeType === "HTTPS";
  const isIcmp = probeType === "ICMP";

  let phaseSamples = [];
  if (isHttp) {
    phaseSamples = await queryInstant(`probe_http_duration_seconds${selector}`);
  } else if (isIcmp) {
    phaseSamples = await queryInstant(`probe_icmp_duration_seconds${selector}`);
  }

  const durationPoints = durationSeries[0]?.values || [];
  const successMap = new Map(
    (successSeries[0]?.values || []).map(([ts, val]) => [Number(ts), toFiniteNumber(val)]),
  );
  const httpMap = new Map(
    (statusSeries[0]?.values || []).map(([ts, val]) => [Number(ts), toFiniteNumber(val)]),
  );

  const allTimestamps = Array.from(
    new Set([
      ...durationPoints.map(([ts]) => Number(ts)),
      ...(successSeries[0]?.values || []).map(([ts]) => Number(ts)),
    ]),
  ).sort((a, b) => a - b);

  const durationMap = new Map(
    durationPoints.map(([ts, val]) => [Number(ts), toFiniteNumber(val)]),
  );

  const points = allTimestamps.map((ts) => {
    const sec = durationMap.get(ts) ?? null;
    const ok = successMap.get(ts) ?? null;
    const httpStatus = httpMap.get(ts) ?? null;
    const date = new Date(ts * 1000);

    return {
      timestamp: date.toISOString(),
      unix: ts,
      time:
        range === "7d" || range === "24h"
          ? date.toLocaleString("id-ID", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
          : date.toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: range === "15m" ? "2-digit" : undefined,
            }),
      latencyMs: sec === null ? null : Number((sec * 1000).toFixed(2)),
      probeSuccess: ok,
      httpStatusCode: httpStatus,
    };
  });

  const phaseOrder = isHttp
    ? ["resolve", "connect", "tls", "processing", "transfer"]
    : ["setup", "resolve", "rtt"];

  const phaseLabels = {
    resolve: "DNS Resolve",
    connect: "TCP Connect",
    tls: "TLS Handshake",
    processing: "Server Processing",
    transfer: "Content Transfer",
    setup: "ICMP Setup",
    rtt: "ICMP RTT",
  };

  const phases = phaseSamples
    .map((sample) => {
      const phaseKey = sample.metric?.phase || "unknown";
      const valSec = toFiniteNumber(sample.value?.[1]);
      return {
        key: phaseKey,
        phase: phaseLabels[phaseKey] || phaseKey,
        ms: valSec === null ? 0 : Number((valSec * 1000).toFixed(2)),
      };
    })
    .sort((a, b) => {
      const ia = phaseOrder.indexOf(a.key);
      const ib = phaseOrder.indexOf(b.key);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  return {
    source: "prometheus",
    range,
    step: cfg.step,
    points,
    phases,
    stats: computeSeriesStats(points),
  };
}

export async function getPrometheusMultiTargetHistory(targets, range = "1h") {
  const cfg = RANGE_CONFIG[range] || RANGE_CONFIG["1h"];
  const endSec = Math.floor(Date.now() / 1000);
  const startSec = Math.floor((Date.now() - cfg.durationMs) / 1000);

  const [durationSeries, successSeries] = await Promise.all([
    queryRange('probe_duration_seconds{job=~"blackbox-http|blackbox-icmp|blackbox-tcp"}', startSec, endSec, cfg.step),
    queryRange('probe_success{job=~"blackbox-http|blackbox-icmp|blackbox-tcp"}', startSec, endSec, cfg.step),
  ]);

  const seriesMeta = [];
  const rowMap = new Map();

  durationSeries.forEach((series, index) => {
    const job = series.metric?.job || "blackbox";
    const instance = series.metric?.instance || `series-${index}`;
    const matchedTarget = targets.find(
      (t) =>
        (t.targetIdLabel && series.metric?.target_id === t.targetIdLabel) ||
        t.id === series.metric?.target_id ||
        (t.job === job && t.instance === instance) ||
        t.address === instance,
    );

    const seriesKey = `s_${index}`;
    const label = matchedTarget?.name || series.metric?.name || instance;
    const probeType = matchedTarget?.probeType || PROBE_BY_JOB[job] || "HTTP";

    seriesMeta.push({
      key: seriesKey,
      name: label,
      probeType,
      instance,
      job,
    });

    for (const [tsRaw, valRaw] of series.values || []) {
      const ts = Number(tsRaw);
      const sec = toFiniteNumber(valRaw);
      if (!rowMap.has(ts)) {
        const date = new Date(ts * 1000);
        rowMap.set(ts, {
          unix: ts,
          timestamp: date.toISOString(),
          time:
            range === "7d" || range === "24h"
              ? date.toLocaleString("id-ID", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : date.toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
        });
      }
      rowMap.get(ts)[seriesKey] = sec === null ? null : Number((sec * 1000).toFixed(2));
    }
  });

  const rows = Array.from(rowMap.values()).sort((a, b) => a.unix - b.unix);

  const allValues = [];
  let upCount = 0;
  let totalSuccess = 0;
  for (const series of successSeries) {
    for (const [, valRaw] of series.values || []) {
      const v = toFiniteNumber(valRaw);
      if (v === 0 || v === 1) {
        totalSuccess += 1;
        if (v === 1) upCount += 1;
      }
    }
  }
  for (const r of rows) {
    for (const meta of seriesMeta) {
      if (typeof r[meta.key] === "number") allValues.push(r[meta.key]);
    }
  }
  allValues.sort((a, b) => a - b);

  return {
    source: "prometheus",
    range,
    step: cfg.step,
    series: seriesMeta,
    rows,
    stats: {
      sampleCount: rows.length,
      avgMs:
        allValues.length > 0
          ? Number((allValues.reduce((s, v) => s + v, 0) / allValues.length).toFixed(2))
          : null,
      p95Ms: allValues.length > 0 ? Number(percentile(allValues, 95).toFixed(2)) : null,
      minMs: allValues.length > 0 ? Number(allValues[0].toFixed(2)) : null,
      maxMs: allValues.length > 0 ? Number(allValues[allValues.length - 1].toFixed(2)) : null,
      uptimePct:
        totalSuccess > 0 ? Number(((upCount / totalSuccess) * 100).toFixed(2)) : null,
    },
  };
}

export async function checkPrometheusReady() {
  try {
    const res = await promApi.get("/targets", { params: { state: "active" } });
    return res.data?.status === "success";
  } catch {
    return false;
  }
}
