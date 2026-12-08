"""Feature engineering for inference.

MUST be identical to `engineer_features()` in the training.
"""
import numpy as np
import pandas as pd

EPS = 1e-6

RAW_FIELDS = [
    "avg_ipt", "bytes_in", "bytes_out", "dest_port", "duration", "entropy",
    "num_pkts_in", "num_pkts_out", "proto", "src_port", "total_entropy",
]


def build_features(flows: list[dict], feature_cols: list[str]) -> pd.DataFrame:
    raw = pd.DataFrame(flows, columns=RAW_FIELDS)
    out = pd.DataFrame(index=raw.index)
    for c in RAW_FIELDS:  # notebook preprocessing: every column -> float32
        out[c] = pd.to_numeric(raw[c], errors="coerce").astype("float32")
    out["duration"] = out["duration"].clip(lower=0)

    pkts_in = out["num_pkts_in"].astype("float64")
    pkts_out = out["num_pkts_out"].astype("float64")
    bytes_in = out["bytes_in"].astype("float64")
    bytes_out = out["bytes_out"].astype("float64")
    total_packets = pkts_in + pkts_out
    total_bytes = bytes_in + bytes_out

    out["total_packets"] = total_packets.astype("float32")
    out["total_bytes"] = total_bytes.astype("float32")
    out["bytes_per_packet"] = (total_bytes / np.maximum(total_packets, EPS)).astype("float32")

    out["pkt_in_out_ratio"] = (pkts_in / np.maximum(pkts_out, EPS)).astype("float32")
    out["byte_in_out_ratio"] = (bytes_in / np.maximum(bytes_out, EPS)).astype("float32")
    out["in_pkt_share"] = (pkts_in / np.maximum(total_packets, EPS)).astype("float32")
    out["in_byte_share"] = (bytes_in / np.maximum(total_bytes, EPS)).astype("float32")
    out["bytes_in_per_pkt"] = (bytes_in / np.maximum(pkts_in, EPS)).astype("float32")
    out["bytes_out_per_pkt"] = (bytes_out / np.maximum(pkts_out, EPS)).astype("float32")

    dur = out["duration"].astype("float64").clip(lower=0)
    out["bytes_per_second"] = (total_bytes / np.maximum(dur, EPS)).astype("float32")
    out["pkts_per_second"] = (total_packets / np.maximum(dur, EPS)).astype("float32")

    out["is_tcp"] = (out["proto"] == 6).astype("float32")
    out["is_udp"] = (out["proto"] == 17).astype("float32")
    out["is_icmp"] = (out["proto"] == 1).astype("float32")

    for p in ("src_port", "dest_port"):  # empty port (ICMP) -> -1 + flag
        out[p + "_missing"] = out[p].isna().astype("float32")
        out[p] = out[p].fillna(-1.0).astype("float32")
        out[p + "_privileged"] = ((out[p] >= 0) & (out[p] < 1024)).astype("float32")
        out[p + "_ephemeral"] = (out[p] >= 49152).astype("float32")

    for c in ("duration", "total_bytes", "bytes_in", "bytes_out", "avg_ipt",
              "bytes_per_second", "pkts_per_second"):
        out["log_" + c] = np.log1p(out[c].astype("float64").clip(lower=0)).astype("float32")

    X = out[feature_cols].astype("float32")
    if not np.isfinite(X.to_numpy()).all():
        raise ValueError("Features contain NaN/inf after engineering")
    return X