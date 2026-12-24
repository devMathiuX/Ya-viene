import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { credentialsFromEnv, ImmClient } from "../imm/client.ts";

const ROOT = resolve(import.meta.dirname, "../../../..");
export const DATA_DIR = join(ROOT, "datos");

export function createClient(): ImmClient {
  const env = join(ROOT, ".env");
  if (existsSync(env)) process.loadEnvFile(env);
  return new ImmClient({ credentials: credentialsFromEnv() });
}

export function save(name: string, data: string | Buffer): string {
  mkdirSync(DATA_DIR, { recursive: true });
  const path = join(DATA_DIR, name);
  writeFileSync(path, data);
  return path;
}

export { percentile } from "../stats.ts";

export function stamp(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 19).replaceAll(":", "");
}

export function fail(error: unknown): never {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
