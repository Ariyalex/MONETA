# MONETA AI Service

Container `ai-service` di docker compose (port 8000). Isinya dua bagian yang sama-sama mengirim hasil
**langsung ke backend** lewat `POST /api/internal/ai/detection-results` (`inference/backend.py`):

1. **Pipeline monitoring**: setiap 5 menit menilai semua target monitoring aktif dari data Prometheus, memakai
   model per target dari tim AI (`model/moneta_if_models/`) bila ada.
2. **Model LUFlow** dari pembuat model (`serve.py` + `model/moneta_model_bundle.joblib`): `POST /predict`
   dan `/predict_csv`. Bila request menyertakan `targetId`, skornya juga dikirim ke backend.

## Alur satu inference cycle

1. Kirim ulang batch tertunda di outbox (`runId` + payload identik).
2. `GET /api/internal/ai/monitoring-targets` → target aktif.
3. Per `target_id`, `query_range` Prometheus untuk baseline 6 jam + window 5 menit:
   `probe_success`, `probe_duration_seconds`, `up`, dan `probe_http_status_code` (HTTP/HTTPS). Target yang
   punya model tim AI juga mengambil durasi per fase (`probe_http_duration_seconds` / `probe_icmp_duration_seconds`).
4. Preprocessing & feature extraction (`inference/timeseries.py`):
   - Data di-align ke grid `step`, sample kosong tetap `NaN`.
   - Latency hanya dari probe sukses.
   - Fitur: failure rate, probe gagal beruntun, latency mean/median/p95/max/std/trend, HTTP error rate,
     coverage.
5. Anomaly detection (`inference/detector.py`):
   - **Aturan availability**, selalu aktif: `TARGET_DOWN` / `HTTP_ERROR` (CRITICAL), `INTERMITTENT_FAILURE`
     (MEDIUM/HIGH), dan `HIGH_LATENCY` bila p95 ≥ 80% timeout.
   - **Isolation Forest per target**: model dari tim AI bila ada (lihat di bawah), selain itu dilatih
     *on-the-fly* dari window-window baseline target itu sendiri. Skor = `-score_samples()` (0..1). Skor ini dianggap anomali hanya bila juga lolos gate signifikansi
     (robust z ≥ 3 dan rasio terhadap median baseline): `LATENCY_SPIKE` → `HIGH_LATENCY`,
     `LATENCY_JITTER` → `LATENCY_INSTABILITY`, `ELEVATED_FAILURE_RATE` → `INTERMITTENT_FAILURE`.
     Metrik yang lolos gate dan melebihi **semua** window baseline tetap menjadi anomali walaupun model tidak
     menandainya (`ABOVE_BASELINE_RANGE`): skor Isolation Forest mentok di luar rentang data latih, jadi
     perlambatan 3x maupun 40x bisa sama-sama berada di bawah ambang.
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

## Model per target dari tim AI (`model/moneta_if_models/`)

Satu file `.joblib` per target berisi `model` (Isolation Forest), `scaler` (StandardScaler), dan `kolom_pakai`
(daftar fitur). `metadata.json` adalah `moneta_if_metadata.json` dari notebook.

| File | Target | Probe | Fitur | Ambang skor |
|---|---|---|---|---|
| `google.com.joblib` | `https://google.com` | HTTPS | 7 fitur durasi + 5 fase HTTP | 0.5925 |
| `kalisa.uinsk.org_.joblib` | `https://kalisa.uinsk.org/` | HTTPS | 7 fitur durasi + 5 fase HTTP | 0.5952 |
| `1.1.1.1.joblib` | `1.1.1.1` | ICMP | 7 fitur durasi + `is_down` + 3 fase ICMP | 0.7462 |
| `8.8.8.8.joblib` | `8.8.8.8` | ICMP | 7 fitur durasi + 3 fase ICMP | 0.6565 |

- **Pemilihan model**: alamat target harus sama dengan target latih (skema, huruf besar, dan `/` penutup diabaikan)
  dan jenis probe cocok. `https://www.google.com` **bukan** `https://google.com`, jadi memakai detektor on-the-fly.
- **Fitur** (`inference/probe_models.py`) disalin dari notebook dan dihitung per sampel: durasi, rolling mean/std 12
  sampel, EWM span 12, delta, rasio, robust z. `tests/test_probe_models.py` memastikan skor sama dengan output notebook.
- **Keputusan**: window ditandai bila ada sampel dengan skor di atas ambang, tetapi incident hanya dibuat bila gate
  signifikansi juga lolos. Model menandai ±1-2,5% sampel normal (parameter `contamination`), jadi tanpa gate sebagian
  besar window 5 menit target HTTP akan menjadi incident. Tanpa gate: `MODEL_OUTLIER_LOW_IMPACT`.
- **`features.model`**: `probeModel`, `ifScore`, `threshold`, `scoredSamples`, `flaggedSamples`, `topFlagged`,
  `baselineFlaggedRatio`.
- **`MODEL_DRIFT`**: model menandai > 20% sampel baseline, artinya kondisi jaringan sudah berbeda dari data latih
  (mis. service dipindah ke server lain). Latih ulang model dari lokasi probe yang baru.
- **Interval**: model dilatih pada scrape 5 detik, sedangkan MONETA minimal 15 detik (12 sampel = 3 menit, bukan 1).
  Pada data latih yang dijarangkan ke 15 detik, model menandai 0-5% sampel; interval lebih panjang belum diuji.
- **Menambah/mengganti model**: taruh `<alamat tanpa skema, "/" menjadi "_">.joblib` di folder ini, naikkan
  `PROBE_MODEL_VERSION`, lalu build ulang. Versi scikit-learn harus tetap 1.6.1. File joblib bisa menjalankan kode
  saat dimuat; hanya pakai file dari tim sendiri.

## Model LUFlow (`/predict`)

`serve.py` dan `model/moneta_model_bundle.joblib` adalah file asli dari pembuat model; **jangan diubah**
(feature engineering identik dengan notebook, scikit-learn dikunci 1.6.1). Bila pembuat model mengirim
paket baru, ganti keduanya bersamaan. Lokasi bundle bisa diubah lewat env `MONETA_BUNDLE`. Bila bundle
tidak ada, pipeline monitoring tetap jalan dan `/predict` membalas 503.

Body `/predict` sama dengan `serve.py`, ditambah `targetId` opsional:

```json
{"targetId": "8d0386ca-b58b-432a-b3e5-dfb35f8130f5",
 "flows": [{"avg_ipt": 318.0, "bytes_in": 270, "bytes_out": 192, "dest_port": 445, "duration": 2.249657,
            "entropy": 4.580617, "num_pkts_in": 7, "num_pkts_out": 9, "proto": 6, "src_port": 7165,
            "time_start": 1592580569220448, "time_end": 1592580571470105, "total_entropy": 2116.2454}]}
```

`/predict_csv`: `multipart/form-data`, field `file` (CSV) dan `targetId` opsional.

Respons = respons `serve.py` (`predictions`, `threshold`, ...). Dengan `targetId`, ditambah `backend`:
`{"runId", "status": "sent" | "queued" | "dropped" | "invalid", ...}`. Satu request = satu `runId` baru
berisi satu result untuk target itu (`inference/flows.py`):

| Field | Isi |
|---|---|
| `modelName` / `modelVersion` | `isolation_forest_luflow` / `training_run_id` bundle |
| `window` | `min(time_start)`..`max(time_end)` flow (LUFlow: mikrodetik); tanpa kolom itu: 5 menit terakhir |
| `isAnomaly` | minimal satu flow `anomaly_score >= threshold` |
| `anomalyScore` | skor flow tertinggi |
| `severity` | rasio flow anomali ≥ 0.5 `HIGH`, ≥ 0.2 `MEDIUM`, selain itu `LOW` |
| `incidentType` | `NETWORK_FLOW_ANOMALY` |
| `features` | jumlah flow, flow anomali, rasio, skor max/mean, kolom yang diisi median, 10 flow teratas |
| `reasonCodes` | `FLOW_ANOMALY`, `MISSING_COLUMNS_IMPUTED` |

Pengiriman memakai retry yang sama (2 percobaan saat request); bila gagal, payload masuk outbox dan
dikirim ulang scheduler dengan `runId` & payload identik. `targetId` butuh pipeline aktif (env wajib terisi),
selain itu 503. Threshold bawaan (±0.427) dituning pada data LUFlow; untuk trafik asli MONETA perlu
kalibrasi ulang.

## Endpoint

| Method | Path | Auth |
|---|---|---|
| GET | `/health` | – (status pipeline + model) |
| POST | `/predict`, `/predict_csv` | `X-API-Key` (= `AI_API_KEY`) |
| GET | `/v1/inference/status` | `X-API-Key` |
| POST | `/v1/inference/run` | `X-API-Key`; jalankan satu cycle sekarang |

Swagger: `http://localhost:8000/docs`.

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
| `PROBE_MODEL_NAME` / `PROBE_MODEL_VERSION` | `moneta-probe-anomaly-detector` / `probe-if-2.0.0` |
| `PROBE_MODELS_DIR` | `./model/moneta_if_models` |
| `MIN_BASELINE_WINDOWS` / `IF_MIN_SCORE_THRESHOLD` | `12` / `0.6` |

## Test

```powershell
pip install -r requirements-dev.txt
python -m pytest -q
```

`tests/test_inference.py` memakai Prometheus & backend palsu. Yang diuji: skenario normal/lambat/down/tanpa
data, cold start, batch > 15 target, retry payload identik, outbox, 401, 409, 400, error Prometheus per target.
`tests/test_probe_models.py` menguji model tim AI: kesamaan skor dengan notebook, pemilihan model, drift, cold start.
`tests/test_flows.py` menguji payload hasil model LUFlow terhadap kontrak backend.
`tests/test_api.py` menguji scheduler, endpoint, dan `/predict` (butuh bundle di `model/`).

## Keterbatasan

- Model tim AI hanya dilatih dari ±1 jam data (2026-12-02) dan belum divalidasi terhadap insiden nyata.
- Baseline tidak membuang periode anomali masa lalu. Gangguan yang berlangsung berjam-jam bisa
  "menjadi normal".
- Saat cold start, kenaikan latency moderat belum terdeteksi sampai baseline cukup (±1 jam).
