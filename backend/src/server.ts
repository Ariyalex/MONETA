import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { prometheusTargetSyncService } from "./modules/monitoring-targets/monitoring-target.dependencies.js";

await prisma.$connect();
await prometheusTargetSyncService.sync();

const server = app.listen(env.PORT, "0.0.0.0", () => {
  console.info(`MONETA api running on port ${env.PORT}`);
});

process.on("SIGTERM", () => {
  server.close();
});
