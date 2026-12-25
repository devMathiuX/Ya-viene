import { parentPort, workerData } from "node:worker_threads";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { BuildResult } from "./builder.ts";
import { buildFromGtfs } from "./gtfs.ts";
import { buildFromOpenData, downloadOpenData } from "./open-data.ts";
import { parsePackage } from "./package.ts";
import type { BuildRequest, BuiltPackage } from "./store.ts";

/** Node corta cada intento de conexión a los 250 ms: desde lejos, y con el hilo ocupado, no alcanza para llegar a Uruguay. */
setDefaultAutoSelectFamilyAttemptTimeout(10_000);

/** Procesar el horario lleva varios segundos de CPU: va en otro hilo para no frenar las respuestas. */
async function build(request: BuildRequest): Promise<BuildResult> {
  if (request.gtfs) return buildFromGtfs(Buffer.from(request.gtfs), request.now);
  const source = await downloadOpenData(request.now);
  const known = new Set(source.stops.map((stop) => stop.id));
  source.stops.push(...request.extraStops.filter((stop) => !known.has(stop.id)));
  return buildFromOpenData(source, request.now, request.previous && parsePackage(request.previous));
}

const { data, warnings } = await build(workerData as BuildRequest);
// La versión solo cambia si cambia el contenido.
const version = createHash("sha256").update(JSON.stringify({ ...data, generatedAt: 0 })).digest("hex").slice(0, 12);
parentPort!.postMessage({ version, warnings, gzip: gzipSync(JSON.stringify(data), { level: 9 }) } satisfies BuiltPackage);
