# Blackbox Exporter & Prometheus — MONETA Network Monitoring

Dokumentasi ringkas dan referensi operasional untuk modul **Blackbox Exporter** dan **Prometheus** pada proyek **MONETA (*Monitoring Network Anomalies*)**.

Dokumen ini melengkapi panduan instalasi lengkap di [PANDUAN_INSTALASI_VPS_WINDOWS11.md](./PANDUAN_INSTALASI_VPS_WINDOWS11.md) serta konfigurasi container pada folder [`../monitoring/`](../monitoring/).

---

## 1. Peran dalam Arsitektur MONETA

Blackbox Exporter bertugas melakukan *active probing* dari luar ke target jaringan (website, API, IP, atau port layanan), lalu mengekspos hasilnya agar di-*scrape* secara berkala oleh Prometheus sebagai data *time-series*.

```mermaid
flowchart LR
    Target["Target Jaringan<br/>(HTTP/HTTPS, ICMP, TCP)"] <-->|"Active Probe"| BB["Blackbox Exporter<br/>(:9115)"]
    BB -->|"GET /probe?target=...&module=..."| PROM["Prometheus TSDB<br/>(:9090)"]
    PROM -->|"HTTP API /api/v1/query & query_range"| AI["Backend / AI Service MONETA<br/>(Feature Extraction & Isolation Forest)"]
```

---

## 2. Dua Mode Deployment

| Aspek | Mode Native Windows 11 *(Aktif di VPS)* | Mode Docker Compose *(Pengembangan / Server Linux)* |
| :--- | :--- | :--- |
| **Lokasi Binary & Config** | `C:\moneta-monitoring\` *(template config: [`./windows-native/`](./windows-native/))* | [`../docker-compose.yml`](../docker-compose.yml) & [`../monitoring/`](../monitoring/) |
| **Alamat Blackbox di `prometheus.yml`** | `127.0.0.1:9115` | `blackbox:9115` |
| **Manajemen Target** | `file_sd_configs` menunjuk ke `C:/zakiatha/capstone/monitoring/targets/` (`http.json`, `icmp.json`, `tcp.json`, refresh `15s`) | `file_sd_configs` di `../monitoring/targets/` (`http.json`, `icmp.json`, `tcp.json`, refresh `15s`) |
| **Auto-Start 24/7** | Task Scheduler (`Moneta-BlackboxExporter`, `Moneta-Prometheus`) sebagai `NT AUTHORITY\SYSTEM` | Docker `restart: unless-stopped` (`cap_add: NET_RAW` untuk ICMP) |
| **Bind Port** | `127.0.0.1:9115` & `127.0.0.1:9090` (lokal/aman) | Internal network `moneta-net` |

---

## 3. Modul Prober yang Dikonfigurasi

Konfigurasi `blackbox.yml` menyediakan modul berikut:

| Nama Modul | Prober | Timeout | Fungsi & Catatan |
| :--- | :--- | :--- | :--- |
| `http_2xx` | `http` | `5s` | Probe `GET` HTTP/HTTPS (`HTTP/1.1`, `HTTP/2.0`), status valid `200, 201, 204, 301, 302`, mengikuti redirect. |
| `http_post_2xx` | `http` | `5s` | Probe `POST` untuk endpoint API (`200, 201, 204`). |
| `icmp` | `icmp` | `5s` | Ping ICMP IPv4 (`preferred_ip_protocol: ip4`) yang digunakan oleh job `blackbox-icmp`. Di Windows wajib berjalan sebagai **Administrator / `SYSTEM`**. |
| `icmp_ping` | `icmp` | `3s` | Alias ping ICMP IPv4 (`preferred_ip_protocol: ip4`) untuk kompatibilitas debug/konfigurasi awal VPS. |
| `tcp_connect` | `tcp` | `5s` | Cek keterjangkauan port TCP tertentu (tersedia di mode native maupun [`../monitoring/blackbox.yml`](../monitoring/blackbox.yml)). |

---

## 4. Target & Status Terverifikasi (Lingkungan VPS Windows 11)

Instalasi native yang berjalan di VPS (`blackbox_exporter v0.29.1`, `prometheus v3.16.0`):

- **Direktori Instalasi:**
  - `C:\moneta-monitoring\blackbox_exporter\blackbox_exporter.exe` + `blackbox.yml`
  - `C:\moneta-monitoring\prometheus\prometheus.exe` + `prometheus.yml` + `data\` (retensi TSDB `30d`, `scrape_interval: 5s`)
- **Referensi Konfigurasi di Repo:**
  - [`./windows-native/blackbox.yml`](./windows-native/blackbox.yml) & [`./windows-native/prometheus.yml`](./windows-native/prometheus.yml)
- **Job & Target Dinamis Aktif (`file_sd_configs`):**
  - `prometheus` → `127.0.0.1:9090`
  - `blackbox-http` → membaca [`../monitoring/targets/http.json`](../monitoring/targets/http.json) (`module: http_2xx`)
  - `blackbox-icmp` → membaca [`../monitoring/targets/icmp.json`](../monitoring/targets/icmp.json) (`module: icmp`)
  - `blackbox-tcp` → membaca [`../monitoring/targets/tcp.json`](../monitoring/targets/tcp.json) (`module: tcp_connect`)

---

## 5. Cara Akses IP, Localhost & Port

Secara default pada instalasi VPS Windows 11, **Blackbox Exporter** dan **Prometheus** di-bind ke alamat loopback **`127.0.0.1`** (hanya bisa diakses dari dalam mesin VPS itu sendiri demi keamanan).

### A. Akses Lokal di Dalam VPS (Browser RDP / PowerShell VPS)

| Layanan | IP & Port | URL Lengkap | Fungsi |
| :--- | :--- | :--- | :--- |
| **Blackbox Exporter (UI)** | `127.0.0.1:9115` | `http://127.0.0.1:9115` *(atau `http://localhost:9115`)* | Dashboard status probe terbaru |
| **Blackbox Probe (HTTP)** | `127.0.0.1:9115` | `http://127.0.0.1:9115/probe?target=https://kalisa.uinsk.org/&module=http_2xx&debug=true` | Tes & debug probe HTTP secara langsung |
| **Blackbox Probe (ICMP)** | `127.0.0.1:9115` | `http://127.0.0.1:9115/probe?target=1.1.1.1&module=icmp_ping&debug=true` | Tes & debug probe ICMP ping |
| **Blackbox Config & Metrics** | `127.0.0.1:9115` | `http://127.0.0.1:9115/config` & `/metrics` | Cek konfigurasi aktif & metrik internal exporter |
| **Prometheus (UI & Query)** | `127.0.0.1:9090` | `http://127.0.0.1:9090` *(atau `http://localhost:9090`)* | Web UI PromQL & grafik metrik |
| **Prometheus Targets** | `127.0.0.1:9090` | `http://127.0.0.1:9090/targets` | Cek status `UP/DOWN` seluruh target |
| **Prometheus HTTP API** | `127.0.0.1:9090` | `http://127.0.0.1:9090/api/v1/query?query=probe_success` | Endpoint API untuk Backend / AI Service MONETA |

> [!TIP]
> Gunakan `127.0.0.1` alih-alih `localhost` jika melakukan panggilan dari skrip backend/Python agar terhindar dari delay resolusi IPv6 (`::1`) di Windows.

### B. Akses dari Komputer / Laptop Luar

Karena bind default adalah `127.0.0.1`, membuka `http://<IP_VPS>:9115` atau `http://<IP_VPS>:9090` dari luar **akan ditolak (Connection Refused)** secara sengaja. Pilih salah satu cara berikut jika ingin mengaksesnya dari laptop Anda:

1. **Opsi 1 — SSH Port Forwarding *(Paling Aman, Tanpa Buka Firewall)***
   Jalankan dari terminal laptop Anda:
   ```bash
   ssh -L 9115:127.0.0.1:9115 -L 9090:127.0.0.1:9090 <user>@<IP_VPS>
   ```
   Setelah terhubung, buka di browser laptop:
   - Blackbox Exporter: `http://localhost:9115`
   - Prometheus: `http://localhost:9090`

2. **Opsi 2 — Akses Langsung via IP VPS / IP LAN *(Khusus IP Terpercaya)***
   - Ubah argumen `--web.listen-address` pada Scheduled Task dari `127.0.0.1:9115` / `127.0.0.1:9090` menjadi `0.0.0.0:9115` / `0.0.0.0:9090` (atau gunakan IP interface spesifik VPS), lalu restart task.
   - Tambahkan aturan Windows Defender Firewall **hanya untuk IP Anda** (jangan dibuka ke semua publik):
     ```powershell
     New-NetFirewallRule -DisplayName "MONETA Monitoring - Trusted IP" -Direction Inbound -Protocol TCP -LocalPort 9090,9115 -RemoteAddress "<IP_LAPTOP_ANDA>" -Action Allow
     ```
   - Cek IP VPS dengan `Get-NetIPAddress -AddressFamily IPv4`, lalu akses via `http://<IP_VPS>:9115` dan `http://<IP_VPS>:9090`.

### C. Akses pada Mode Docker Compose (`../docker-compose.yml`)

- **Komunikasi antar container (`moneta-net`):**
  - Blackbox Exporter: `http://blackbox:9115`
  - Prometheus: `http://prometheus:9090`
- **Dari host saat mode dev (`docker-compose.dev.yml`):**
  - Prometheus dapat diakses di `http://localhost:9090` (port `9090:9090` sudah di-expose pada override dev; Blackbox tetap internal di `blackbox:9115`).

---

## 6. Metrik Penting untuk Rule-Based & AI (Isolation Forest)

Backend dan AI Service MONETA mengambil metrik dari endpoint HTTP Prometheus (`http://127.0.0.1:9090/api/v1/query` atau `query_range`):

| Metrik | Makna | Kegunaan di MONETA |
| :--- | :--- | :--- |
| `probe_success` | `1` = berhasil, `0` = gagal | Baseline rule-based (down / unreachable) & perhitungan *failure rate*. |
| `probe_duration_seconds` | Total waktu eksekusi probe (detik) | Fitur utama AI: rata-rata latency, maksimum, standar deviasi/jitter, dan p95. |
| `probe_http_duration_seconds` | Rincian fase HTTP (`resolve`, `connect`, `tls`, `processing`, `transfer`) | Mendeteksi degradasi per fase (mis. TLS lambat atau server lambat merespons) sebelum target benar-benar down. |
| `probe_http_status_code` | Kode status HTTP yang diterima | Verifikasi error aplikasi (`4xx`/`5xx`) pada probe HTTP/HTTPS. |
| `probe_icmp_duration_seconds` | Rincian fase ICMP (`resolve`, `setup`, `rtt`) | Mengukur *round-trip time* (RTT) murni pada target IP/router. |

---

## 7. Perintah Operasional Cepat (PowerShell Administrator)

### Cek Status Layanan & Port
```powershell
Get-ScheduledTask -TaskName "Moneta-*" | Select-Object TaskName, State
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in @(9090, 9115) }
```

### Debug Probe Langsung ke Blackbox Exporter
```powershell
# Tes probe HTTP
Invoke-WebRequest "http://127.0.0.1:9115/probe?target=https://kalisa.uinsk.org/&module=http_2xx&debug=true" -UseBasicParsing | Select-Object -ExpandProperty Content

# Tes probe ICMP
Invoke-WebRequest "http://127.0.0.1:9115/probe?target=1.1.1.1&module=icmp_ping&debug=true" -UseBasicParsing | Select-Object -ExpandProperty Content
```

### Cek Status Scrape & Query Prometheus
```powershell
# Status seluruh target
(Invoke-RestMethod "http://127.0.0.1:9090/api/v1/targets").data.activeTargets |
  Select-Object @{N='Job';E={$_.labels.job}}, @{N='Instance';E={$_.labels.instance}}, health, lastError

# Query metrik probe_success
Invoke-RestMethod "http://127.0.0.1:9090/api/v1/query?query=probe_success" | ConvertTo-Json -Depth 5
```

### Validasi Config & Hot-Reload Prometheus Setelah Ubah Target
```powershell
C:\moneta-monitoring\blackbox_exporter\blackbox_exporter.exe --config.file="C:\moneta-monitoring\blackbox_exporter\blackbox.yml" --config.check
C:\moneta-monitoring\prometheus\promtool.exe check config "C:\moneta-monitoring\prometheus\prometheus.yml"
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:9090/-/reload"
```

### Cara Mengaktifkan, Menghentikan, dan Merestart Layanan (Native Windows 11)

> Jalankan seluruh perintah berikut di **PowerShell (Run as administrator)**.

#### A. Mengaktifkan (Start)
```powershell
# Jalankan Blackbox Exporter terlebih dahulu, lalu Prometheus
Start-ScheduledTask -TaskName "Moneta-BlackboxExporter"
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName "Moneta-Prometheus"

# Pastikan status keduanya "Running"
Get-ScheduledTask -TaskName "Moneta-*" | Select-Object TaskName, State
```

#### B. Menghentikan (Stop)
```powershell
# Hentikan Prometheus dan Blackbox Exporter via Task Scheduler
Stop-ScheduledTask -TaskName "Moneta-Prometheus", "Moneta-BlackboxExporter"

# (Opsional) Jika masih ada proses manual yang tertinggal di background, paksa hentikan
Get-Process -Name "prometheus", "blackbox_exporter" -ErrorAction SilentlyContinue | Stop-Process -Force

# Pastikan port 9090 dan 9115 sudah kosong
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(9090, 9115) }
```

#### C. Merestart (Restart)
```powershell
# Urutan aman: stop keduanya -> start Blackbox -> tunggu 2 detik -> start Prometheus
Stop-ScheduledTask -TaskName "Moneta-Prometheus", "Moneta-BlackboxExporter"
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskName "Moneta-BlackboxExporter"
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName "Moneta-Prometheus"

# Verifikasi status
Get-ScheduledTask -TaskName "Moneta-*" | Select-Object TaskName, State
```

#### D. Nonaktifkan / Aktifkan Auto-Start Saat Boot (Maintenance)
```powershell
# Nonaktifkan sementara agar tidak otomatis menyala saat VPS reboot
Disable-ScheduledTask -TaskName "Moneta-BlackboxExporter", "Moneta-Prometheus"

# Aktifkan kembali auto-start saat boot
Enable-ScheduledTask -TaskName "Moneta-BlackboxExporter", "Moneta-Prometheus"
```

#### E. Jika Menjalankan Mode Docker Compose (`../docker-compose.yml`)
```powershell
# Mengaktifkan hanya container monitoring
docker compose up -d blackbox prometheus

# Merestart container monitoring
docker compose restart blackbox prometheus

# Menghentikan container monitoring
docker compose stop blackbox prometheus
```

---

## 8. Catatan Keamanan

- **Jangan membuka port `9115` atau `9090` ke publik (`0.0.0.0/0`).**
  - Port `9115` terbuka ke publik berisiko disalahgunakan untuk *SSRF / open probing*.
  - Port `9090` dengan flag `--web.enable-lifecycle` memungkinkan perintah `/-/reload` dan `/-/quit` jika tidak dibatasi ke `127.0.0.1` atau IP backend spesifik melalui Windows Firewall.
- Gunakan `127.0.0.1` apabila Backend/AI MONETA berjalan di mesin yang sama, atau batasi akses inbound melalui Windows Defender Firewall / Cloudflare Tunnel jika dipanggil dari server terpisah.
