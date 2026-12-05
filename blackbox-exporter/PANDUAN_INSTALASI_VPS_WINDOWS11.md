---
title: "Panduan Lengkap Instalasi Blackbox Exporter & Prometheus di VPS Windows 11"
project: "MONETA (Sistem Monitoring Jaringan dengan Deteksi Anomali Berbasis AI)"
date: 2026-11-29
author: "Zaki Atha Maheswara (Tim DevOps & Jaringan)"
target_os: "Windows 11 (x64 / amd64)"
status: "Production Ready"
tags:
  - capstone
  - moneta
  - blackbox-exporter
  - prometheus
  - windows-11
  - vps
  - network-monitoring
---

# 🖥️ PANDUAN INSTALASI LENGKAP BLACKBOX EXPORTER & PROMETHEUS DI VPS WINDOWS 11

> [!NOTE] Ringkasan Konteks Proyek MONETA
> Dokumen ini merupakan panduan *end-to-end* untuk memasang, mengonfigurasi, mengamankan, dan mengaktifkan fitur *auto-start* **Prometheus + Blackbox Exporter** di **VPS Kampus berbasis Windows 11**.
>
> Sesuai catatan rapat Zoom 22 November 2026 ([[TRANSKRIP_LENGKAP_ZOOM_22_NOV]]), server kampus memiliki jadwal **restart otomatis pada pukul 00.00 WIB**. Oleh karena itu, panduan ini dirancang agar layanan monitoring **otomatis menyala kembali setelah VPS restart tanpa perlu login RDP terlebih dahulu**.

---

## 🧭 1. Arsitektur & Pemilihan Metode Instalasi di VPS Windows 11

```mermaid
flowchart TB
    subgraph VPS["VPS Kampus (Windows 11 x64)"]
        TS["Windows Task Scheduler<br/>(Trigger: AtStartup | User: SYSTEM)"]
        TS -->|Auto-Start Saat Boot| BB["Blackbox Exporter :9115<br/>(HTTP & ICMP Prober)"]
        TS -->|Auto-Start Saat Boot| PROM["Prometheus :9090<br/>(Time-Series DB, Scrape 5s)"]

        PROM -->|"GET http://127.0.0.1:9115/probe"| BB
        BRIDGE["Backend / AI MONETA<br/>(prometheus_ai_bridge.py)"] -->|"HTTP API /api/v1/query_range"| PROM
    end

    BB -->|"Probe HTTP (http_2xx)"| WEB["Target Web<br/>(https://kalisa.uinsk.org/)"]
    BB -->|"Probe ICMP (icmp_ping)"| IP["Target IP / Router<br/>(1.1.1.1, 8.8.8.8)"]
```

### Mengapa Direkomendasikan Mode **Native Windows 11** (Tanpa Docker) untuk VPS Kampus?

| Kriteria | Metode 1: Native Binary Windows 11 *(Direkomendasikan)* | Metode 2: Docker Desktop + WSL2 |
| :--- | :--- | :--- |
| **Ketergantungan Virtualisasi** | **Tidak butuh Hyper-V / Nested Virtualization.** Selalu jalan di semua VPS Windows 11. | **Sering gagal** jika admin server kampus mematikan *Nested Virtualization* pada VM. |
| **Auto-Start Setelah Restart Malam** | **Sangat Andal.** Berjalan via *Task Scheduler (`SYSTEM`)* atau *NSSM* **sebelum ada user login RDP**. | Docker Desktop berorientasi GUI dan sering baru aktif setelah user login ke desktop RDP. |
| **Konsumsi RAM & CPU** | Sangat ringan (~30–120 MB RAM). | Berat (butuh alokasi VM Linux WSL2 minimal 1–2 GB RAM tambahan). |
| **Dukungan ICMP Ping** | Jalan mulus jika dijalankan sebagai `Administrator` / `NT AUTHORITY\SYSTEM`. | Jalan di container dengan `cap_add: NET_RAW`. |

> [!TIP] Keputusan Praktis
> Gunakan **Metode 1 (Native Windows 11)** sebagai jalur utama di VPS kampus. Panduan **Metode 2 (Docker Desktop)** tetap disertakan di [[#7. Metode Alternatif: Jika Memakai Docker Desktop di Windows 11]] jika VPS Anda dipastikan mendukung virtualisasi penuh.

---

## 🛠️ 2. Persiapan Awal VPS Windows 11

1. **Login ke VPS** menggunakan **Remote Desktop Connection (`mstsc.exe`)** dengan akun yang memiliki hak **Administrator**.
2. **Buka PowerShell sebagai Administrator**:
   * Klik menu **Start** $\rightarrow$ ketik `PowerShell` $\rightarrow$ klik kanan **Windows PowerShell** $\rightarrow$ pilih **Run as administrator**.
3. **Verifikasi Arsitektur OS & Konektivitas Keluar**:
   Jalankan perintah berikut di PowerShell Administrator:
   ```powershell
   [Environment]::Is64BitOperatingSystem
   Test-NetConnection -ComputerName github.com -Port 443
   Test-NetConnection -ComputerName kalisa.uinsk.org -Port 443
   ```
   Pastikan ketiganya bernilai `True` (`TcpTestSucceeded : True`).
4. **Siapkan Struktur Folder Standar**:
   Seluruh file aplikasi dan data monitoring akan diletakkan di direktori berikut agar rapi dan mudah di-backup:
   ```text
   C:\moneta-monitoring\
   ├── blackbox_exporter\
   │   ├── blackbox_exporter.exe
   │   └── blackbox.yml
   └── prometheus\
       ├── prometheus.exe
       ├── prometheus.yml
       └── data\               <-- Penyimpanan Time-Series Database (TSDB)
   ```

---

## 🚀 3. Instalasi Blackbox Exporter & Prometheus (Pilih Salah Satu Cara)

Di dalam repositori Capstone Anda sudah disediakan folder siap pakai:
* `windows-vps/blackbox.yml`
* `windows-vps/prometheus.yml`
* `windows-vps/install_moneta_monitoring.ps1`
* `windows-vps/verify_monitoring.ps1`

Anda bisa memilih **Cara A (Otomatis via Script)** atau **Cara B (Manual Step-by-Step)** agar memahami setiap detailnya.

---

### Cara A: Instalasi Otomatis Menggunakan Script PowerShell *(Paling Cepat)*

1. Salin folder `windows-vps` dari proyek `capstone` ke VPS Windows 11 (misalnya ke `C:\Users\<UserAnda>\Desktop\windows-vps`).
2. Buka **PowerShell (Run as administrator)** dan masuk ke folder tersebut:
   ```powershell
   cd "$env:USERPROFILE\Desktop\windows-vps"
   ```
3. Izinkan eksekusi script hanya untuk sesi PowerShell saat ini:
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
   ```
4. Jalankan installer otomatis:
   ```powershell
   .\install_moneta_monitoring.ps1
   ```
   **Apa yang otomatis dikerjakan script ini?**
   * Mengunduh rilis terbaru `blackbox_exporter` (`windows-amd64.zip`) dan `prometheus` (`windows-amd64.zip`) langsung dari GitHub Releases resmi.
   * Mengekstrak binary ke `C:\moneta-monitoring\blackbox_exporter\` dan `C:\moneta-monitoring\prometheus\`.
   * Menyalin `blackbox.yml` dan `prometheus.yml` yang sudah dikonfigurasi dengan alamat lokal `127.0.0.1:9115`.
   * Mendaftarkan **2 Scheduled Task** (`Moneta-BlackboxExporter` dan `Moneta-Prometheus`) berstatus `AtStartup` sebagai `NT AUTHORITY\SYSTEM`, lalu langsung menjalankannya.

5. Setelah selesai, langsung jalankan script verifikasi:
   ```powershell
   .\verify_monitoring.ps1
   ```

> [!NOTE] Opsi Tambahan pada Script Installer
> * Jika ingin mereset file konfigurasi ke bawaan script: tambahkan `-ForceConfig`
> * Jika ingin mengubah masa simpan data historis (default `30d`): tambahkan `-RetentionTime 60d`
> * Jika Backend/Grafana berada di **server lain** dan butuh mengakses port `9090`/`9115` dari luar VPS: tambahkan `-ExposeNetwork` *(wajib lanjut baca bagian Firewall di Bab 6!)*.

---

### Cara B: Instalasi Manual Step-by-Step *(Untuk Pemahaman & Dokumentasi Laporan)*

Jika Anda ingin melakukan instalasi dari nol secara manual tanpa script:

#### Langkah 1: Buat Folder Kerja
Jalankan di PowerShell Administrator:
```powershell
New-Item -ItemType Directory -Path "C:\moneta-monitoring\blackbox_exporter", "C:\moneta-monitoring\prometheus\data" -Force
```

#### Langkah 2: Unduh & Ekstrak Blackbox Exporter + Prometheus dari GitHub Releases
Anda bisa mengunduh lewat browser dari:
* [Releases prometheus/blackbox_exporter](https://github.com/prometheus/blackbox_exporter/releases) $\rightarrow$ pilih aset `blackbox_exporter-<versi>.windows-amd64.zip` (misal `v0.29.1`).
* [Releases prometheus/prometheus](https://github.com/prometheus/prometheus/releases) $\rightarrow$ pilih aset `prometheus-<versi>.windows-amd64.zip` (misal `v3.16.0`).

Atau jalankan langsung via PowerShell agar otomatis mengambil versi terbaru:
```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# 1. Unduh & ekstrak Blackbox Exporter
$bbUrl = (Invoke-RestMethod "https://api.github.com/repos/prometheus/blackbox_exporter/releases/latest").assets |
  Where-Object { $_.name -like "*windows-amd64.zip" } | Select-Object -First 1 -ExpandProperty browser_download_url
Invoke-WebRequest -Uri $bbUrl -OutFile "$env:TEMP\blackbox.zip"
Expand-Archive "$env:TEMP\blackbox.zip" -DestinationPath "$env:TEMP\bb_ext" -Force
Copy-Item "$env:TEMP\bb_ext\*\*" "C:\moneta-monitoring\blackbox_exporter\" -Recurse -Force

# 2. Unduh & ekstrak Prometheus
$promUrl = (Invoke-RestMethod "https://api.github.com/repos/prometheus/prometheus/releases/latest").assets |
  Where-Object { $_.name -like "*windows-amd64.zip" } | Select-Object -First 1 -ExpandProperty browser_download_url
Invoke-WebRequest -Uri $promUrl -OutFile "$env:TEMP\prometheus.zip"
Expand-Archive "$env:TEMP\prometheus.zip" -DestinationPath "$env:TEMP\prom_ext" -Force
Copy-Item "$env:TEMP\prom_ext\*\*" "C:\moneta-monitoring\prometheus\" -Recurse -Force
```

#### Langkah 3: Buat File Konfigurasi `blackbox.yml`
Simpan isi berikut ke **`C:\moneta-monitoring\blackbox_exporter\blackbox.yml`**:
```yaml
modules:
  http_2xx:
    prober: http
    timeout: 5s
    http:
      valid_http_versions: ["HTTP/1.1", "HTTP/2.0"]
      valid_status_codes: [200, 201, 204, 301, 302]
      method: GET
      follow_redirects: true
      fail_if_ssl: false

  http_post_2xx:
    prober: http
    timeout: 5s
    http:
      valid_status_codes: [200, 201, 204]
      method: POST

  icmp_ping:
    prober: icmp
    timeout: 3s
    icmp:
      preferred_ip_protocol: ip4
```

> [!IMPORTANT] Mengapa `preferred_ip_protocol: ip4` wajib ada di Windows?
> Windows 11 sering mengutamakan IPv6 saat melakukan resolusi ICMP. Jika jaringan VPS kampus atau target tidak mendukung routing IPv6 dengan benar, probe ICMP bisa timeout. Memaksa `ip4` mencegah kegagalan palsu tersebut.

#### Langkah 4: Buat File Konfigurasi `prometheus.yml`
Simpan isi berikut ke **`C:\moneta-monitoring\prometheus\prometheus.yml`**:

> [!WARNING] Perbedaan Penting dengan File di Folder `docker/`
> Pada `docker/prometheus.yml`, alamat Blackbox ditulis `blackbox-exporter:9115` (nama service internal Docker). Di **Windows 11 Native**, hostname Docker tidak dikenali, jadi **wajib diganti menjadi `127.0.0.1:9115`**.

```yaml
global:
  scrape_interval: 5s       # Interval scraping setiap 5 detik
  evaluation_interval: 5s

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['127.0.0.1:9090']

  - job_name: 'blackbox_http'
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
        - https://kalisa.uinsk.org/
        - https://google.com
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: 127.0.0.1:9115

  - job_name: 'blackbox_icmp'
    metrics_path: /probe
    params:
      module: [icmp_ping]
    static_configs:
      - targets:
        - 1.1.1.1
        - 8.8.8.8
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: 127.0.0.1:9115
```

---

## 🧪 4. Uji Coba Manual Pertama & Verifikasi Hasil Probe

Jika Anda menginstal dengan **Cara B (Manual)**, lakukan pengujian awal di **2 jendela PowerShell Administrator** sebelum menjadikannya service background:

### Terminal 1 — Jalankan Blackbox Exporter
```powershell
cd C:\moneta-monitoring\blackbox_exporter
.\blackbox_exporter.exe --config.file="C:\moneta-monitoring\blackbox_exporter\blackbox.yml" --web.listen-address="127.0.0.1:9115"
```

### Terminal 2 — Jalankan Prometheus
```powershell
cd C:\moneta-monitoring\prometheus
.\prometheus.exe --config.file="C:\moneta-monitoring\prometheus\prometheus.yml" --storage.tsdb.path="C:\moneta-monitoring\prometheus\data" --storage.tsdb.retention.time=30d --web.listen-address="127.0.0.1:9090" --web.enable-lifecycle
```

### Cek di Browser VPS atau PowerShell Baru:
1. **Web UI Blackbox Exporter**: Buka `http://127.0.0.1:9115`
2. **Tes Probe HTTP (Mode Debug)**: Buka URL berikut di browser:
   ```text
   http://127.0.0.1:9115/probe?target=https://kalisa.uinsk.org/&module=http_2xx&debug=true
   ```
   Pastikan pada output bawah terdapat `probe_success 1` dan `probe_http_status_code 200`.
3. **Tes Probe ICMP Ping (Mode Debug)**: Buka URL berikut di browser:
   ```text
   http://127.0.0.1:9115/probe?target=1.1.1.1&module=icmp_ping&debug=true
   ```
   Pastikan muncul `probe_success 1` dan `probe_icmp_duration_seconds{phase="rtt"}`. *(Jika bernilai `0` pada ICMP, pastikan Terminal 1 dibuka dengan **Run as administrator**)*.
4. **Cek Status Scrape Prometheus**: Buka `http://127.0.0.1:9090/targets`
   Pastikan seluruh job (`prometheus`, `blackbox_http`, `blackbox_icmp`) berstatus **`UP`** (hijau).
5. **Cek Query Metrik PromQL**: Buka `http://127.0.0.1:9090/query`, lalu coba jalankan query:
   * `probe_success`
   * `probe_duration_seconds`
   * `probe_http_duration_seconds`

Setelah pengujian manual sukses, tekan `Ctrl + C` di kedua terminal agar port `9115` dan `9090` kosong kembali sebelum dipasang sebagai *Auto-Start* permanen di Bab 5.

---

## 🔁 5. Konfigurasi Auto-Start 24/7 (Aman Saat VPS Restart Jam 12 Malam)

> [!WARNING] Jangan Gunakan `sc.exe create` Secara Langsung!
> `blackbox_exporter.exe` dan `prometheus.exe` adalah program konsol Go yang tidak memiliki *hook* Windows Service Control Manager (SCM). Jika Anda memaksa mendaftarkannya langsung via `sc.exe create`, Windows akan menolak saat dijalankan dengan pesan **`Error 1053: The service did not respond to the start or control request in a timely fashion`**.

Jika Anda tidak memakai `install_moneta_monitoring.ps1` (Cara A), pilih salah satu dari 2 cara resmi berikut agar berjalan permanen 24/7:

### Opsi 5A: Windows Task Scheduler (`NT AUTHORITY\SYSTEM`) — *Tanpa Aplikasi Tambahan*
Menjalankan keduanya sebagai `SYSTEM` saat komputer boot (`AtStartup`), dengan durasi eksekusi tak terbatas dan auto-restart otomatis jika crash:

```powershell
# Daftarkan Blackbox Exporter
$bbAction = New-ScheduledTaskAction `
  -Execute "C:\moneta-monitoring\blackbox_exporter\blackbox_exporter.exe" `
  -Argument '--config.file="C:\moneta-monitoring\blackbox_exporter\blackbox.yml" --web.listen-address="127.0.0.1:9115"' `
  -WorkingDirectory "C:\moneta-monitoring\blackbox_exporter"

$bbTrigger = New-ScheduledTaskTrigger -AtStartup
$sysPrincipal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$taskSettings = New-ScheduledTaskSettingsSet `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable

Register-ScheduledTask -TaskName "Moneta-BlackboxExporter" -Action $bbAction -Trigger $bbTrigger -Principal $sysPrincipal -Settings $taskSettings -Force

# Daftarkan Prometheus
$promAction = New-ScheduledTaskAction `
  -Execute "C:\moneta-monitoring\prometheus\prometheus.exe" `
  -Argument '--config.file="C:\moneta-monitoring\prometheus\prometheus.yml" --storage.tsdb.path="C:\moneta-monitoring\prometheus\data" --storage.tsdb.retention.time=30d --web.listen-address="127.0.0.1:9090" --web.enable-lifecycle' `
  -WorkingDirectory "C:\moneta-monitoring\prometheus"

Register-ScheduledTask -TaskName "Moneta-Prometheus" -Action $promAction -Trigger $bbTrigger -Principal $sysPrincipal -Settings $taskSettings -Force

# Jalankan langsung sekarang
Start-ScheduledTask -TaskName "Moneta-BlackboxExporter"
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName "Moneta-Prometheus"
```

**Verifikasi Task Berjalan:**
```powershell
Get-ScheduledTask -TaskName "Moneta-*" | Select-Object TaskName, State
```
Keduanya harus berstatus `Running`. Untuk menguji efek restart server jam 12 malam, Anda bisa reboot VPS (`Restart-Computer`) dan setelah VPS nyala kembali, langsung uji `http://127.0.0.1:9090` dan `http://127.0.0.1:9115`.

---

### Opsi 5B: Menggunakan NSSM *(Jika Ingin Muncul di `services.msc`)*
Jika tim DevOps lebih nyaman mengelola layanan lewat `services.msc`:
1. Unduh **NSSM** dari [nssm.cc](https://nssm.cc/) dan letakkan `nssm.exe` di `C:\moneta-monitoring\nssm.exe`.
2. Jalankan di PowerShell Administrator:
   ```powershell
   C:\moneta-monitoring\nssm.exe install MonetaBlackbox "C:\moneta-monitoring\blackbox_exporter\blackbox_exporter.exe"
   C:\moneta-monitoring\nssm.exe set MonetaBlackbox AppDirectory "C:\moneta-monitoring\blackbox_exporter"
   C:\moneta-monitoring\nssm.exe set MonetaBlackbox AppParameters '--config.file="C:\moneta-monitoring\blackbox_exporter\blackbox.yml" --web.listen-address="127.0.0.1:9115"'
   C:\moneta-monitoring\nssm.exe set MonetaBlackbox ObjectName LocalSystem
   C:\moneta-monitoring\nssm.exe set MonetaBlackbox Start SERVICE_AUTO_START

   C:\moneta-monitoring\nssm.exe install MonetaPrometheus "C:\moneta-monitoring\prometheus\prometheus.exe"
   C:\moneta-monitoring\nssm.exe set MonetaPrometheus AppDirectory "C:\moneta-monitoring\prometheus"
   C:\moneta-monitoring\nssm.exe set MonetaPrometheus AppParameters '--config.file="C:\moneta-monitoring\prometheus\prometheus.yml" --storage.tsdb.path="C:\moneta-monitoring\prometheus\data" --storage.tsdb.retention.time=30d --web.listen-address="127.0.0.1:9090" --web.enable-lifecycle'
   C:\moneta-monitoring\nssm.exe set MonetaPrometheus ObjectName LocalSystem
   C:\moneta-monitoring\nssm.exe set MonetaPrometheus Start SERVICE_AUTO_START

   net start MonetaBlackbox
   net start MonetaPrometheus
   ```

---

## 🔒 6. Keamanan Jaringan & Windows Defender Firewall

> [!CAUTION] Jangan Buka Port `9090` & `9115` ke Publik (`0.0.0.0/0`)!
> * **Blackbox Exporter (`9115`)** tanpa pembatasan akses bisa disalahgunakan pihak luar sebagai *open HTTP/ICMP probe proxy* (SSRF / amplification) melalui parameter `?target=...`.
> * **Prometheus (`9090`)** dengan `--web.enable-lifecycle` memungkinkan request `POST /-/reload` atau `/-/quit` mematikan/mereload Prometheus jika terbuka ke publik tanpa firewall/autentikasi!

### Skenario A: Backend MONETA & Prometheus di VPS yang Sama *(Paling Aman)*
* Biarkan `--web.listen-address="127.0.0.1:9115"` dan `--web.listen-address="127.0.0.1:9090"` (pengaturan default panduan ini).
* Tidak perlu membuka port `9090` atau `9115` di Windows Firewall sama sekali!
* Backend/AI MONETA di VPS yang sama tetap bisa mengakses `http://127.0.0.1:9090/api/v1/query`, sementara pihak luar tidak bisa menyentuh port tersebut.

### Skenario B: Backend/Grafana di Server Terpisah Butuh Akses ke VPS Ini
1. Jalankan ulang installer atau ubah argumen listen address menjadi `0.0.0.0:9090` (dan sebaiknya **tetap `127.0.0.1:9115`** untuk Blackbox Exporter karena hanya Prometheus lokal yang memanggil Blackbox!).
2. Buka port `9090` di **Windows Defender Firewall hanya untuk IP spesifik server Backend/Grafana** (ganti `<IP_SERVER_BACKEND>` dengan IP asli):
   ```powershell
   New-NetFirewallRule `
     -DisplayName "MONETA Prometheus - Backend Only" `
     -Direction Inbound `
     -Protocol TCP `
     -LocalPort 9090 `
     -RemoteAddress "<IP_SERVER_BACKEND>" `
     -Action Allow
   ```
3. *(Rekomendasi Lanjutan)*: Jika ingin diakses lewat domain oleh tim tanpa membuka port firewall VPS kampus sama sekali, gunakan **Cloudflare Tunnel (`cloudflared`)** + **Cloudflare Access** di depan dashboard web MONETA.

---

## 🐳 7. Metode Alternatif: Jika Memakai Docker Desktop di Windows 11

Gunakan metode ini **hanya jika** VPS Windows 11 Anda mendukung virtualisasi (Hyper-V / WSL2):
1. Cek di PowerShell Administrator apakah virtualisasi aktif di VM:
   ```powershell
   systeminfo | Select-String -Pattern "Hyper-V|Virtualization"
   ```
   Jika muncul `Virtualization Enabled In Firmware: Yes` (atau `A hypervisor has been detected`), berarti VPS mendukung Docker/WSL2. Jika `No`, tetap gunakan **Metode 1 (Native Windows 11)** di Bab 3.
2. Aktifkan WSL2 dan install Docker Desktop:
   ```powershell
   wsl --install --no-distribution
   winget install -e --id Docker.DockerDesktop
   ```
3. Restart VPS, buka **Docker Desktop** sekali untuk menyetujui lisensi dan mengaktifkan *Start Docker Desktop when you sign in to your computer*.
4. Salin folder `docker/` dari proyek Capstone Anda ke VPS (misal `C:\moneta-capstone\docker\`), lalu jalankan:
   ```powershell
   cd C:\moneta-capstone\docker
   docker compose up -d
   docker compose ps
   ```

> [!NOTE] Catatan Penting Reboot Jam 12 Malam pada Docker Desktop
> Docker Desktop di Windows secara default baru menyala setelah ada user yang login ke desktop Windows. Jika VPS kampus melakukan *auto-restart* jam 00:00 WIB tanpa *auto-logon* user, kontainer Docker tidak akan langsung aktif sampai Anda RDP kembali—berbeda dengan **Metode 1 (Task Scheduler `SYSTEM`)** yang langsung menyala saat boot.

---

## ⚙️ 8. Operasional Harian & Troubleshooting

### A. Cara Menambah Target Baru & Reload Prometheus Tanpa Restart
1. Edit file `C:\moneta-monitoring\prometheus\prometheus.yml` dan tambahkan target baru di bawah `blackbox_http` atau `blackbox_icmp`.
2. Validasi sintaks YAML menggunakan `promtool.exe` (bawaan di dalam folder `prometheus`):
   ```powershell
   C:\moneta-monitoring\prometheus\promtool.exe check config "C:\moneta-monitoring\prometheus\prometheus.yml"
   ```
   Pastikan muncul **`SUCCESS`**.
3. Reload Prometheus tanpa mematikan layanan:
   ```powershell
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:9090/-/reload"
   ```

### B. Cara Stop / Start / Restart Layanan (Task Scheduler)
```powershell
# Restart Blackbox Exporter & Prometheus
Stop-ScheduledTask -TaskName "Moneta-Prometheus", "Moneta-BlackboxExporter"
Start-ScheduledTask -TaskName "Moneta-BlackboxExporter"
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName "Moneta-Prometheus"
```

### C. Verifikasi Koneksi untuk `prometheus_ai_bridge.py`
Pastikan Backend/AI MONETA bisa mengambil data dari API Prometheus lewat perintah ini:
```powershell
Invoke-RestMethod "http://127.0.0.1:9090/api/v1/query?query=probe_duration_seconds" | ConvertTo-Json -Depth 5
```

### D. Tabel Troubleshooting Masalah Umum di Windows 11 VPS

| Gejala / Error | Penyebab Utama | Solusi Cepat |
| :--- | :--- | :--- |
| **`Error 1053`** saat pakai `sc.exe start` | Binary Go tidak memiliki *Windows Service SCM hook*. | Jangan pakai `sc.exe` langsung; gunakan **Task Scheduler (Opsi 5A)** atau **NSSM (Opsi 5B)**. |
| **`probe_success 0`** khusus modul **`icmp_ping`** | Dijalankan bukan sebagai Administrator/SYSTEM, atau mencoba IPv6 yang tidak aktif, atau ICMP diblokir firewall VPS/kampus. | 1. Jalankan sebagai **Administrator / `NT AUTHORITY\SYSTEM`**.<br>2. Pastikan `preferred_ip_protocol: ip4` ada di `blackbox.yml`.<br>3. Cek `Test-NetConnection 1.1.1.1` atau ping manual `ping 1.1.1.1`. |
| **`dial tcp: lookup blackbox-exporter: no such host`** | `prometheus.yml` masih menyalin konfigurasi Docker (`blackbox-exporter:9115`). | Ubah `replacement: blackbox-exporter:9115` menjadi `replacement: 127.0.0.1:9115`. |
| **`listen tcp 127.0.0.1:9090: bind: Only one usage...`** | Port `9090` atau `9115` sudah dipakai proses lama yang masih berjalan. | Cek PID dengan `Get-NetTCPConnection -LocalPort 9090,9115`, lalu hentikan proses/task lama sebelum start ulang. |
| **Script `.ps1` ditolak `cannot be loaded because running scripts is disabled`** | Kebijakan `ExecutionPolicy` default Windows. | Jalankan `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force` di PowerShell sebelum menjalankan script. |
| **`probe_success 0`** pada target HTTPS (`kalisa.uinsk.org`) | SSL error, firewall kampus blokir outbound, atau timeout terlalu singkat (`5s`). | Buka `http://127.0.0.1:9115/probe?target=https://kalisa.uinsk.org/&module=http_2xx&debug=true` untuk membaca log penyebab pastinya. |
