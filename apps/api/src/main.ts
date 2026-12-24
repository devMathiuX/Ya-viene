import { existsSync } from "node:fs";
import { createApp } from "./app.ts";
import { configFromEnv } from "./config.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = configFromEnv();
const app = await createApp(config);
app.start();
await app.server.listen({ port: config.port, host: config.host });
console.log(`Ya Viene escucha en el puerto ${config.port}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.stop().then(() => process.exit(0)));
}
