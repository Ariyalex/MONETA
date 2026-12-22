import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": {
          target: env.VITE_PROXY_TARGET || "http://localhost:3000",
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyRequest) => {
              proxyRequest.removeHeader("origin");
            });
          },
        },
        "/prom": {
          target: env.VITE_PROMETHEUS_PROXY_TARGET || "http://localhost:9090",
          rewrite: (path) => path.replace(/^\/prom/, ""),
        },
      },
    },
  };
});
