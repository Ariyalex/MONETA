# MONETA — Monitoring Network Anomalies

MONETA is an AI-assisted network monitoring platform that collects availability and performance metrics, detects unusual network behavior, and helps administrators investigate and manage incidents from a centralized application.

The project combines active network probing, time-series monitoring, hybrid anomaly detection, and incident lifecycle management.

> **Project status:** The monitoring infrastructure, backend API, database layer, and AI service are implemented. The React frontend is present in the repository but is still under development and should be considered a work in progress.

## Overview

Network administrators need more than a simple up/down indicator to understand service degradation. Increased response time, unstable latency, intermittent probe failures, or HTTP errors can indicate an emerging issue before a service becomes completely unavailable.

MONETA collects network measurements at regular intervals and combines rule-based checks with Isolation Forest anomaly detection. Detection results are stored by the backend and can be correlated with incidents, reviewed, and tracked through an auditable event history.

### Core capabilities

- **Target management** — register, update, pause, resume, and remove monitoring targets.
- **Active probing** — monitor HTTP, HTTPS, ICMP, and TCP targets through Blackbox Exporter.
- **Time-series storage and querying** — collect probe metrics with Prometheus and retrieve current metrics or historical series.
- **Hybrid anomaly detection** — combine availability rules with Isolation Forest models.
- **Detection history** — retain model metadata, analysis windows, anomaly scores, extracted features, and reason codes.
- **Incident management** — create or update incidents, deduplicate repeated detections, track severity and status, and preserve notes and event history.
- **Dashboard aggregation API** — provide a consolidated summary of target, incident, and detection statistics.
- **AI inference API** — expose a separate LUFlow flow-scoring endpoint in addition to the scheduled monitoring pipeline.

## Architecture

MONETA runs as a Docker Compose application. PostgreSQL stores application data, Prometheus stores time-series metrics, and Blackbox Exporter performs active probes. The backend owns application persistence and business logic. The AI service reads metrics from Prometheus and submits inference results to the backend through an authenticated internal API.

```mermaid
flowchart TB
    USER["Administrator / Browser"] --> NGINX["Nginx :80"]
    NGINX -->|"/api/*"| API["Express Backend :3000"]
    NGINX -->|"/prom/api/v1/* (GET)"| PROM["Prometheus :9090"]

    API <--> DB[("PostgreSQL :5432")]
    API -->|"Generate target files"| FILES[("Shared target JSON files")]
    FILES --> PROM

    PROM -->|"Probe requests"| BB["Blackbox Exporter :9115"]
    BB --> TARGETS["Monitored targets<br/>HTTP / HTTPS / ICMP / TCP"]

    AI["Python AI Service :8000"] -->|"Read active targets"| API
    AI -->|"Query time-series"| PROM
    AI -->|"Submit detection batches"| API
    AI -->|"Optional LUFlow scoring"| FLOW["Flow records / CSV"]
```

### Main components

| Component | Technology | Responsibility |
|---|---|---|
| Web frontend | React, Vite, Axios, Recharts | Browser interface for monitoring, detections, and incidents. Work in progress. |
| Reverse proxy | Nginx | Serves the frontend, forwards `/api/` to the backend, and exposes read-only Prometheus API access through `/prom/api/v1/`. |
| Backend API | Node.js, Express, TypeScript | Authentication, target management, metrics API, dashboard aggregation, detection ingestion, and incident management. |
| Application database | PostgreSQL 16 | Users, monitoring targets, detection results, incidents, and incident events. |
| ORM and schema | Prisma 7 | Database schema, migrations, generated client, and database access. |
| Metrics database | Prometheus | Scrapes and retains monitoring time-series data. |
| Probe engine | Prometheus Blackbox Exporter | Performs HTTP, HTTPS, ICMP, and TCP probes. |
| AI service | Python 3.11, FastAPI | Scheduled time-series inference and optional LUFlow flow scoring. |
| Anomaly model | scikit-learn Isolation Forest | Detects deviations from historical behavior and scores flow records. |

### Monitoring data flow

1. An administrator registers a target using the application.
2. The backend persists the target in PostgreSQL and synchronizes active targets into JSON files under `monitoring/targets/`.
3. Prometheus discovers those files through `file_sd_configs` and refreshes target discovery periodically.
4. Prometheus requests probe results from Blackbox Exporter.
5. Prometheus stores the resulting time-series metrics.
6. The backend queries Prometheus for dashboard summaries, current target metrics, and historical metrics.
7. The AI service independently queries Prometheus for the active targets and analysis windows.
8. The AI service submits inference results to the backend. The backend validates and persists the results and manages related incidents.

The AI service does **not** connect directly to PostgreSQL. The backend remains the owner of application data and incident business rules.

## Monitoring scope

MONETA uses a centralized probing model: measurements describe reachability and performance from the machine running the monitoring stack. They do not represent every network path or every end user's experience.

| Probe type | Blackbox module | Purpose |
|---|---|---|
| `HTTP` | `http_2xx` | Checks an HTTP endpoint and its response status. |
| `HTTPS` | `http_2xx` | Checks an HTTPS endpoint, including TLS and response behavior. |
| `ICMP` | `icmp` | Checks IP reachability using ICMP. |
| `TCP` | `tcp_connect` | Checks whether a TCP port can be reached. |

The Prometheus configuration uses three file-based target groups:

- `monitoring/targets/http.json`
- `monitoring/targets/icmp.json`
- `monitoring/targets/tcp.json`

The backend maintains these files from active database targets. Prometheus refreshes file-based discovery every 15 seconds. Per-target scrape intervals and timeouts are represented in target labels.

Important metrics include:

- `probe_success` — whether the probe succeeded.
- `probe_duration_seconds` — total probe duration.
- `probe_http_status_code` — HTTP response status for HTTP/HTTPS probes.
- `probe_http_duration_seconds` — HTTP phase timings when provided by the exporter.
- `probe_icmp_duration_seconds` — ICMP phase timings when provided by the exporter.
- `up` — whether Prometheus can scrape the exporter for the target.

`probe_success` and `up` describe different conditions: a failed target probe does not necessarily mean that Prometheus or Blackbox Exporter is unavailable.

The default Compose configuration retains Prometheus time-series data for 30 days.

## AI anomaly detection

The AI service contains two inference paths.

### 1. Scheduled monitoring pipeline

The scheduled pipeline evaluates active monitoring targets using Prometheus time-series data. Its default configuration runs an inference cycle every five minutes, evaluates a five-minute detection window, and uses up to six hours of preceding data as the baseline.

A typical cycle performs the following steps:

1. Retry pending result batches from the local outbox.
2. Retrieve active monitoring targets from the backend.
3. Query Prometheus for probe success, probe duration, exporter availability, and HTTP status where applicable.
4. Align samples to a regular time grid and extract features.
5. Evaluate availability rules and Isolation Forest anomaly detection.
6. Submit results to the backend in batches of up to 15 targets.

The extracted features include failure rate, consecutive failures, latency mean, median, p95, maximum, standard deviation, latency trend, HTTP error rate, and sample coverage.

The detector is hybrid:

- **Availability rules** identify explicit conditions such as unreachable targets, HTTP errors, repeated probe failures, and latency approaching the configured timeout.
- **Isolation Forest** detects behavior that deviates from the target's baseline.
- **Significance gates** compare candidate anomalies with robust baseline statistics to avoid turning small fluctuations into incidents.

Pre-trained per-target Isolation Forest models are loaded from `ai-service/model/moneta_if_models/` when a compatible model exists for the target address and probe type. Targets without a matching pre-trained model use an Isolation Forest fitted from their available baseline windows. When the baseline is insufficient, the detector relies on availability rules.

A missing time-series window is treated as `NO_DATA`, not automatically as an anomaly.

### 2. LUFlow flow-scoring API

The AI service also exposes a separate model bundle through `/predict` and `/predict_csv`. This path scores network flow records using the LUFlow Isolation Forest model stored in `ai-service/model/moneta_model_bundle.joblib`.

When a request includes a valid `targetId`, the service can transform the scoring output into a detection result and submit it to the backend. Without `targetId`, the endpoint returns the model scoring response without creating an application detection record.

The LUFlow model path is separate from the scheduled Prometheus time-series pipeline; its input is flow data rather than Blackbox Exporter metrics.

### Reliable delivery and idempotency

The AI service retries transient backend failures using the same payload and `runId`. If delivery still fails, the batch is stored in a persistent outbox volume and retried in a later inference cycle. Invalid payloads and expired outbox entries are moved to a dead-letter directory.

The backend applies idempotency to repeated submissions so a retried batch does not create duplicate detection records for the same run and target.

## Detection results and incidents

A **detection result** represents the output of an inference evaluation. An **incident** represents an issue that requires review or tracking. Not every detection result creates an incident.

When a result meets incident criteria, the backend creates or updates an incident. Repeated detections are correlated using an incident fingerprint. The backend can update the incident's last-seen time and detection count rather than generating a new incident for every inference cycle.

Supported incident statuses:

| Status | Description |
|---|---|
| `OPEN` | The incident is awaiting review. |
| `INVESTIGATING` | The incident is being investigated. |
| `RESOLVED` | The issue has been resolved. |
| `IGNORED` | The incident has been intentionally dismissed or marked as not requiring action. |

Incident status changes and notes are stored as `IncidentEvent` records. Events include their type, actor when available, relevant old and new values, note content, and timestamp.

Monitoring targets can be deleted without deleting the historical detection and incident records. Target snapshot fields preserve the target name, address, and probe type for historical context.

## Database model

The Prisma schema defines the following main entities:

| Model | Purpose |
|---|---|
| `User` | Administrator account and password hash. |
| `MonitoringTarget` | Target address, probe type, intervals, timeout, activation state, and creator. |
| `DetectionResult` | Inference output, model metadata, features, analysis window, and optional target/incident references. |
| `Incident` | Incident classification, severity, status, deduplication fingerprint, and lifecycle timestamps. |
| `IncidentEvent` | Audit timeline for status changes and incident notes. |

PostgreSQL stores application data. Prometheus is responsible for time-series metrics; those metrics are not copied into PostgreSQL as individual samples.

## API reference

The backend API base path is `/api`. User-facing API endpoints require the administrator's HttpOnly authentication cookie unless noted otherwise.

| Method | Endpoint | Authentication | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Backend and database health check. |
| `POST` | `/api/auth/login` | Public | Authenticate and set the HttpOnly cookie. |
| `GET` | `/api/auth/me` | Cookie | Retrieve the authenticated administrator profile. |
| `POST` | `/api/auth/logout` | Public | Clear the authentication cookie. |
| `GET` | `/api/monitoring-targets` | Cookie | List targets with pagination, search, and filters. |
| `POST` | `/api/monitoring-targets` | Cookie | Create a monitoring target. |
| `GET` | `/api/monitoring-targets/:id` | Cookie | Retrieve a target. |
| `PATCH` | `/api/monitoring-targets/:id` | Cookie | Update target configuration. |
| `PATCH` | `/api/monitoring-targets/:id/status` | Cookie | Activate or deactivate a target. |
| `DELETE` | `/api/monitoring-targets/:id` | Cookie | Delete a target while preserving historical snapshots. |
| `GET` | `/api/monitoring-targets/:id/metrics` | Cookie | Retrieve current monitoring metrics. |
| `GET` | `/api/monitoring-targets/:id/history` | Cookie | Retrieve time-series history. |
| `GET` | `/api/dashboard/summary` | Cookie | Retrieve aggregated target, incident, and detection statistics. |
| `GET` | `/api/detection-results` | Cookie | List detection results with pagination and filters. |
| `GET` | `/api/detection-results/:id` | Cookie | Retrieve a detection result and related records. |
| `GET` | `/api/incidents` | Cookie | List incidents with pagination and filters. |
| `GET` | `/api/incidents/:id` | Cookie | Retrieve incident details. |
| `GET` | `/api/incidents/:id/events` | Cookie | Retrieve the incident event timeline. |
| `PATCH` | `/api/incidents/:id/status` | Cookie | Update incident status. |
| `POST` | `/api/incidents/:id/notes` | Cookie | Add an incident note. |
| `GET` | `/api/internal/ai/monitoring-targets` | Bearer token | Provide active targets to the AI service. |
| `POST` | `/api/internal/ai/detection-results` | Bearer token | Ingest a batch of AI detection results. |

Additional query parameters and request/response schemas are documented by the OpenAPI specification.

### API documentation

When the backend runs outside production mode:

- Swagger UI: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs.json`

### AI service endpoints

The AI service listens on port `8000`.

| Method | Endpoint | Authentication | Description |
|---|---|---|---|
| `GET` | `/health` | Public | AI service, pipeline, and model status. |
| `GET` | `/v1/inference/status` | `X-API-Key` | Scheduler configuration, latest run, model list, and outbox status. |
| `POST` | `/v1/inference/run` | `X-API-Key` | Trigger one monitoring inference cycle. |
| `POST` | `/predict` | `X-API-Key` | Score flow records submitted as JSON. |
| `POST` | `/predict_csv` | `X-API-Key` | Score a CSV file upload. |

FastAPI documentation: `http://localhost:8000/docs`.

The internal backend-to-AI integration uses a separate Bearer token. Do not confuse `AI_API_KEY` (external access to AI service endpoints) with `AI_SERVICE_TOKEN` (AI service authentication to backend internal endpoints).

## Repository structure

```text
MONETA/
├── ai-service/
│   ├── inference/                 # Scheduler, data processing, detection, and delivery
│   ├── model/                     # Isolation Forest and LUFlow model artifacts
│   ├── tests/                     # Python tests
│   ├── main.py                    # FastAPI application
│   ├── serve.py                   # LUFlow model serving implementation
│   ├── requirements.txt
│   └── Dockerfile
├── backend/
│   ├── prisma/
│   │   ├── migrations/            # Database migrations
│   │   ├── schema.prisma
│   │   └── seed.ts                # Initial administrator seed
│   ├── src/
│   │   ├── config/
│   │   ├── docs/                  # OpenAPI registration
│   │   ├── infrastructure/        # Prometheus client and target sync
│   │   ├── middlewares/
│   │   └── modules/               # Auth, targets, monitoring, AI, incidents, dashboard
│   ├── package.json
│   └── Dockerfile
├── blackbox-exporter/             # Exporter documentation and Windows-native guide
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   └── services/
│   ├── Dockerfile
│   └── package.json
├── monitoring/
│   ├── blackbox.yml
│   ├── prometheus.yml
│   └── targets/                   # File-based service discovery JSON
├── docker-compose.yml
├── docker-compose.dev.yml
├── .env.example
└── README.md
```

## Getting started

### Prerequisites

- Docker Engine and Docker Compose v2.
- Git.
- Python 3.11 only if running the AI service tests outside Docker.
- Available host ports for the default stack: `80`, `3000`, `8000`, and `5433`.

### 1. Clone the repository

```bash
git clone https://github.com/Ariyalex/MONETA.git
cd MONETA
```

### 2. Configure environment variables

Copy the example environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` before starting the application.

| Variable | Purpose | Requirement |
|---|---|---|
| `POSTGRES_USER` | PostgreSQL username. | Required. |
| `POSTGRES_PASSWORD` | PostgreSQL password. | Required; use a strong value. |
| `POSTGRES_DB` | Application database name. | Required. |
| `JWT_SECRET` | Signs administrator authentication tokens. | At least 32 characters. |
| `SEED_ADMIN_USERNAME` | Initial administrator username. | Required for seeding. |
| `SEED_ADMIN_PASSWORD` | Initial administrator password. | At least 12 characters. |
| `AI_API_KEY` | Protects AI service prediction and inference-control endpoints. | Required. |
| `AI_SERVICE_TOKEN` | Shared Bearer token for AI service to backend internal API communication. | At least 32 characters; the same value is used by both services. |
| `AI_SERVICE_URL` | AI service URL available to the backend container. | Defaults to `http://ai-service:8000`. |

Generate strong random values for secrets instead of using the example placeholders. For example:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Use separate values for `JWT_SECRET`, `AI_API_KEY`, and `AI_SERVICE_TOKEN`. Never commit the real `.env` file.

### 3. Build and start the application

```bash
docker compose up --build -d
```

On startup, the backend container waits until PostgreSQL is accepting TCP connections and automatically runs `npm run db:setup`:

1. `db:generate` — generates the Prisma client.
2. `db:migrate:deploy` — applies all pending Prisma migrations.
3. `db:seed` — creates the initial administrator account if the username does not already exist (does not overwrite an existing user's password).

On a fresh PostgreSQL volume, `postgres` also creates `POSTGRES_DB` and the dedicated `moneta_test` database via `docker/postgres/01-create-test-db.sql`.

The default Compose file is configured for development/demo use: the backend runs from the `dev` Dockerfile target with `NODE_ENV=development`. The production stages are defined in the backend and frontend Dockerfiles, but a production deployment should use a production-specific Compose configuration, production secrets, HTTPS termination, and an explicit migration step.

Check the running services:

```bash
docker compose ps
docker compose logs -f backend ai-service
```

If you ever need to run the database setup commands manually:

```bash
docker compose run --rm --no-deps backend npm run db:setup
```

### 4. Open the application

| Service | URL | Notes |
|---|---|---|
| Web application | `http://localhost` | Served by Nginx. Frontend is still under development. |
| Backend API | `http://localhost:3000` | Express API. |
| Backend Swagger | `http://localhost:3000/api/docs` | Available outside production mode. |
| AI service | `http://localhost:8000` | FastAPI service. |
| AI service Swagger | `http://localhost:8000/docs` | FastAPI interactive API documentation. |
| PostgreSQL | `localhost:5433` | Host mapping to container port `5432`. |

Prometheus and Blackbox Exporter are intentionally kept inside the Docker network in the default Compose configuration. They are not published as public host ports.

## Development mode

The development Compose override starts the Vite development server and exposes Prometheus and PostgreSQL for local development.

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

Development URLs:

- Frontend (Vite): `http://localhost:5173`
- Backend API: `http://localhost:3000`
- AI service: `http://localhost:8000`
- Prometheus: `http://localhost:9090`

The frontend's Vite configuration proxies `/api` to the backend and `/prom` to Prometheus. The default proxy targets can be overridden with `VITE_PROXY_TARGET` and `VITE_PROMETHEUS_PROXY_TARGET`.

To stop the stack:

```bash
docker compose down
```

To remove the persistent database, Prometheus, and AI outbox volumes as well, use `docker compose down -v`. **This deletes persisted application and monitoring data.**

## Testing

### Backend integration tests

The backend uses Vitest and Supertest. Integration tests are located alongside the backend modules.

Run the backend test suite inside Docker using the test database URL configured by Compose:

```bash
docker compose run --rm --no-deps backend sh -c 'NODE_ENV=test DATABASE_URL="$TEST_DATABASE_URL" npm test -- --reporter=verbose'
```

The Compose file points `TEST_DATABASE_URL` to a separate database named `moneta_test`. Fresh PostgreSQL volumes create it automatically via `docker/postgres/01-create-test-db.sql`. If you are using an older volume created before that script existed, create it once manually, then apply the Prisma migrations to it before running the suite:

```bash
# Create the dedicated test database (run once; uses POSTGRES_USER from the container environment).
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE moneta_test;"'

# Apply migrations to the test database, then run the integration suite.
docker compose run --rm --no-deps backend sh -c 'NODE_ENV=test DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate:deploy && NODE_ENV=test DATABASE_URL="$TEST_DATABASE_URL" npm test -- --reporter=verbose'
```

If `moneta_test` already exists, skip the database creation command. Do not run integration tests against a production database.

Useful backend scripts:

```bash
npm run typecheck
npm run build
npm test
```

Run these scripts from the `backend/` directory when the required environment variables and database are available.

### AI service tests

The AI service uses pytest.

```bash
cd ai-service
python -m venv .venv
```

Activate the virtual environment, then install test dependencies and run the suite:

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

The tests cover the inference pipeline, API behavior, result delivery, and parity checks for the pre-trained probe models.

## Configuration reference

The scheduled inference pipeline reads additional optional settings from its environment. Defaults are defined in `ai-service/inference/config.py`.

| Setting | Default | Description |
|---|---:|---|
| `INFERENCE_ENABLED` | `true` | Enables or disables the scheduled pipeline. |
| `INFERENCE_INTERVAL_SECONDS` | `300` | Time between inference cycles; minimum 30 seconds. |
| `DETECTION_WINDOW_SECONDS` | `300` | Duration of the current analysis window. |
| `BASELINE_SECONDS` | `21600` | Historical baseline duration (six hours). |
| `EVALUATION_DELAY_SECONDS` | `15` | Waits for the most recent Prometheus scrape before evaluation. |
| `PROMETHEUS_MIN_STEP_SECONDS` | `15` | Minimum query step. |
| `INFERENCE_CONCURRENCY` | `4` | Maximum number of targets analyzed concurrently. |
| `SUBMIT_BATCH_SIZE` | `15` | Maximum results per backend batch. |
| `SUBMIT_MAX_ATTEMPTS` | `5` | Maximum delivery attempts per batch. |
| `OUTBOX_MAX_AGE_SECONDS` | `86400` | Maximum outbox age before dead-lettering. |
| `MIN_BASELINE_WINDOWS` | `12` | Minimum baseline windows for Isolation Forest. |
| `IF_MIN_SCORE_THRESHOLD` | `0.6` | Minimum Isolation Forest score threshold for the on-the-fly model. |

To override these settings in Docker Compose, pass the desired variables through the `ai-service.environment` section.

## Security and operational notes

- Keep `.env` and all production secrets out of version control.
- Use strong values for `JWT_SECRET`, `AI_API_KEY`, and `AI_SERVICE_TOKEN`.
- The backend stores administrator passwords using Argon2id and uses an HttpOnly cookie for authentication.
- The internal AI endpoints require a Bearer token and should not be exposed as public application endpoints.
- Do not expose Prometheus (`9090`) or Blackbox Exporter (`9115`) directly to the public internet. Blackbox Exporter can be abused as an open probing endpoint.
- The default Docker Compose network keeps PostgreSQL, Prometheus, and Blackbox Exporter available to application containers without publishing their ports (except the configured PostgreSQL host mapping).
- Monitoring results represent the perspective of the central MONETA deployment. Add only targets that the operator is authorized to monitor.
- The LUFlow model bundle and joblib probe models are trusted executable artifacts. Only load model files from trusted project sources.

## Current limitations

- The frontend is not yet complete; backend and AI functionality can be exercised through their APIs and Swagger documentation.
- Monitoring is performed from one central probing location. Distributed probes and multi-site network visibility are outside the current deployment model.
- The scheduled AI pipeline depends on sufficient historical Prometheus data. During cold start or when baseline coverage is insufficient, some anomaly checks fall back to availability rules.
- Pre-trained per-target models are specific to the target address and probe type for which they were trained. A target without a matching model uses the baseline-trained fallback detector.
- The LUFlow flow-scoring endpoint is a separate input path and should not be interpreted as the same data source as the Prometheus time-series pipeline.
- Model performance should be validated against additional representative network conditions before relying on it for operational decisions.

## Additional documentation

- [AI service documentation](ai-service/README.md)
- [Blackbox Exporter and Prometheus guide](blackbox-exporter/README.md)
- [Windows 11 VPS installation guide](blackbox-exporter/PANDUAN_INSTALASI_VPS_WINDOWS11.md)
- [Frontend documentation](frontend/README.md)

## License

See [LICENSE](LICENSE).
