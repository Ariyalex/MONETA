# MONETA Frontend

The frontend uses the backend API under `/api` and keeps authentication in the
backend's HttpOnly cookie. Sign in with an account configured for the backend.

## Local development

From this directory:

```sh
npm install
npm run dev
```

Vite proxies `/api` to `http://localhost:3000` by default. Override the proxy
target with `VITE_PROXY_TARGET` when the backend runs at a different address.
For example, the development Docker Compose configuration points it to
`http://backend:3000`.

To bypass the Vite proxy, set `VITE_API_URL` to the backend API base URL,
including `/api` (for example `https://api.example.com/api`). For direct
cross-origin requests, the backend must allow the frontend origin in its CORS
configuration; using the development proxy avoids that browser-side setup.

## Backend API coverage

The dashboard, monitoring targets, incidents, and anomaly detections use the
corresponding backend endpoints. The backend currently does not expose a raw
log-stream endpoint, so the Log Detection page shows live anomaly detection
records instead of sample logs.
