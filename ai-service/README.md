---
title: MONETA AI Service
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 8000
pinned: false
---

# MONETA AI Service

Isolation Forest (LUFlow) anomaly scoring API.

- `GET  /health`
- `GET  /v1/model-info`  (header `X-API-Key`)
- `POST /v1/predict`     (header `X-API-Key`)
- Swagger: `/docs`

`anomaly_score`: higher = more anomalous. `is_anomaly = score >= threshold`.