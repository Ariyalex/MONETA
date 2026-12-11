import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getMonitoringHistory } from "../services/monitoringTargetService";

function NetworkChart({ target, range }) {
  const [result, setResult] = useState(null);
  const requestKey = target ? `${target.id}:${range}` : "";

  useEffect(() => {
    let active = true;

    if (!target) {
      return () => {
        active = false;
      };
    }

    getMonitoringHistory(target.id, range)
      .then((history) => {
        if (!active) return;
        const points = history.series.probeDurationSeconds.map((point) => ({
          time: new Date(point.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          latency: point.value == null ? null : Number((point.value * 1000).toFixed(2)),
        }));
        setResult({ key: requestKey, data: points });
      })
      .catch((requestError) => {
        if (active) {
            setResult({
              key: requestKey,
              error: requestError.response?.data?.message || requestError.message,
            });
        }
      });

    return () => {
      active = false;
    };
  }, [target, range, requestKey]);

  if (!target) return <div className="network-chart chart-message">Add an active target to view monitoring history.</div>;
  if (result?.key !== requestKey) return <div className="network-chart chart-message">Loading monitoring history...</div>;
  if (result.error) return <div className="network-chart chart-message" role="status">{result.error}</div>;
  if (result.data.length === 0) return <div className="network-chart chart-message">No monitoring history is available for this range.</div>;

  return (
    <div className="network-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={result.data} margin={{ top: 15, right: 10, left: -15, bottom: 5 }}>
          <defs>
            <linearGradient id="latencyGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#43d8ef" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#43d8ef" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#263247" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "#8492a8", fontSize: 10 }} interval="preserveStartEnd" />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#8492a8", fontSize: 10 }} tickFormatter={(value) => `${value} ms`} domain={[0, "auto"]} />
          <Tooltip formatter={(value) => [`${value} ms`, "Latency"]} />
          <Area type="monotone" dataKey="latency" name="Latency" stroke="#43d8ef" strokeWidth={2} fill="url(#latencyGradient)" connectNulls={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export default NetworkChart;
