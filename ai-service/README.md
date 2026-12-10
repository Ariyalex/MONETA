# MONETA AI Service (pipeline monitoring)

Container `ai-service` di docker compose. Setiap 5 menit menilai semua target monitoring aktif dan
mengirim hasilnya ke backend. Model LUFlow (`/predict`) **tidak** ada di sini, tetapi di repo
Hugging Face Space terpisah: <https://huggingface.co/spaces/Thoru213/Moneta-AI-Service>.

## Alur satu inference cycle

1. Kirim ulang batch tertunda di outbox (`runId` + payload identik).
2. `GET /api/internal/ai/monitoring-targets` → target aktif.
3. Per `target_id`, `query_range` Prometheus untuk baseline 6 jam + window 5 menit:
   `probe_success`, `probe_duration_seconds`, `up`, dan `probe_http_status_code` (HTTP/HTTPS).
4. Preprocessing & feature extraction (`inference/timeseries.py`):
   - Data di-align ke grid `step`, sample kosong tetap `NaN`.
   - Latency hanya dari probe sukses.
   - Fitur: failure rate, probe gagal beruntun, latency mean/median/p95/max/std/trend, HTTP error rate,
     coverage.
5. Anomaly detection (`inference/detector.py`):
   - **Aturan availability**, selalu aktif: `TARGET_DOWN` / `HTTP_ERROR` (CRITICAL), `INTERMITTENT_FAILURE`
     (MEDIUM/HIGH), dan `HIGH_LATENCY` bila p95 ≥ 80% timeout.
   - **Isolation Forest per target**, dilatih *on-the-fly* dari window-window baseline target itu sendiri.
     Skor = `-score_samples()` (0..1). Skor ini dianggap anomali hanya bila juga lolos gate signifikansi
     (robust z ≥ 3 dan rasio terhadap median baseline): `LATENCY_SPIKE` → `HIGH_LATENCY`,
     `LATENCY_JITTER` → `LATENCY_INSTABILITY`, `ELEVATED_FAILURE_RATE` → `INTERMITTENT_FAILURE`.
   - Baseline < 12 window (target baru) → hanya aturan (`INSUFFICIENT_BASELINE`).
     Tidak ada data → `NO_DATA`, bukan anomali.
6. `POST /api/internal/ai/detection-results`:
   - Satu `runId` (UUID v4) per cycle, dipecah per 15 result (batas backend) dengan `runId` yang sama.
   - Fitur dan info model dikirim di `features`, alasan di `reasonCodes`.

### Retry pengiriman

| Respons backend | Tindakan |
|---|---|
| 200 | selesai (duplikat aman, backend idempoten per `runId:targetId`) |
| network error, timeout, 408/425/429/5xx | retry dengan **payload & runId identik**, backoff 2–60 s + jitter, maks 5× |
| masih gagal, atau 401/403 | payload disimpan apa adanya di `data/outbox/` dan dikirim ulang di awal cycle berikutnya (kedaluwarsa 24 jam → `data/outbox/dead/`) |
| 404/409 (target dihapus/nonaktif) | transaksi backend di-rollback; target itu dibuang dan sisa batch dikirim ulang dengan `runId` sama |
| 400 | tidak di-retry; payload + error disimpan di `data/outbox/dead/` |

## Endpoint

| Method | Path | Auth |
|---|---|---|
| GET | `/health` | – |
| GET | `/v1/inference/status` | `X-API-Key` (= `AI_API_KEY`) |
| POST | `/v1/inference/run` | `X-API-Key`; jalankan satu cycle sekarang |

CLI: `python -m inference` menjalankan satu cycle dan mencetak ringkasannya.

## Konfigurasi

Wajib: `BACKEND_URL`, `PROMETHEUS_URL`, `AI_SERVICE_TOKEN` (sama dengan `AI_SERVICE_TOKEN` backend;
fallback ke `API_KEY`). Bila ada yang kosong, service tetap jalan tetapi pipeline tidak start.

| Variabel | Default |
|---|---|
| `INFERENCE_ENABLED` | `true` |
| `INFERENCE_INTERVAL_SECONDS` / `DETECTION_WINDOW_SECONDS` | `300` / `300` |
| `BASELINE_SECONDS` | `21600` |
| `EVALUATION_DELAY_SECONDS` | `15` |
| `PROMETHEUS_MIN_STEP_SECONDS` | `15` |
| `INFERENCE_CONCURRENCY` | `4` |
| `SUBMIT_BATCH_SIZE` (maks 15) / `SUBMIT_MAX_ATTEMPTS` | `15` / `5` |
| `SUBMIT_BACKOFF_SECONDS` / `SUBMIT_BACKOFF_MAX_SECONDS` | `2` / `60` |
| `HTTP_TIMEOUT_SECONDS` | `10` |
| `OUTBOX_DIR` / `OUTBOX_MAX_AGE_SECONDS` | `./data/outbox` / `86400` |
| `PROBE_MODEL_NAME` / `PROBE_MODEL_VERSION` | `moneta-probe-anomaly-detector` / `probe-if-1.0.0` |
| `MIN_BASELINE_WINDOWS` / `IF_MIN_SCORE_THRESHOLD` | `12` / `0.6` |

## Test

```powershell
pip install -r requirements-dev.txt
python -m pytest -q
```

`tests/test_inference.py` memakai Prometheus & backend palsu. Yang diuji: skenario normal/lambat/down/tanpa
data, cold start, batch > 15 target, retry payload identik, outbox, 401, 409, 400, error Prometheus per target.
`tests/test_api.py` menguji scheduler dan endpoint.

## Keterbatasan

- Baseline tidak membuang periode anomali masa lalu. Gangguan yang berlangsung berjam-jam bisa
  "menjadi normal".
- Saat cold start, kenaikan latency moderat belum terdeteksi sampai baseline cukup (±1 jam).
