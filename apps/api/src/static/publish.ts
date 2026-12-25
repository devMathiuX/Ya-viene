/** Arma los horarios desde los datos abiertos y los deja en un archivo: `node apps/api/src/static/publish.ts salida/horarios.json.gz [dirección de los publicados]`. */
import { writeFileSync } from "node:fs";
import { assertComplete, parsePackage } from "./package.ts";
import { NO_SPECIAL } from "./open-data.ts";
import { NO_SUBURBAN } from "./suburban.ts";
import { runWorker } from "./store.ts";

/** En diciembre de 2026 eran 37.700. Con menos de dos tercios, algo falló en la fuente. */
const USUAL_TRIPS = 37_000;

/** Sin los horarios especiales conviene conservar los publicados, si son recientes. */
const RECENT_MS = 3 * 86_400_000;

const [file, currentUrl] = process.argv.slice(2);
if (!file) throw new Error("Falta el archivo de salida");
const published = await downloadCurrent(currentUrl);
for (let attempt = 1; ; attempt++) {
  try {
    const built = await runWorker({ now: Date.now(), gtfs: undefined, extraStops: [], previous: published });
    assertComplete(parsePackage(built.gzip), USUAL_TRIPS);
    if (built.warnings.some((warning) => warning.startsWith(NO_SPECIAL)) && (attempt < 4 || isRecent(published))) throw new Error(built.warnings.join(", "));
    // En el último intento se publica igual, con los suburbanos anteriores.
    if (attempt < 4 && built.warnings.some((warning) => warning.startsWith(NO_SUBURBAN))) throw new Error(built.warnings.join(", "));
    writeFileSync(file, built.gzip);
    console.log(`Horarios ${built.version}, ${built.gzip.length} bytes. ${built.warnings.join(", ")}`);
    break;
  } catch (error) {
    if (attempt === 4) throw error;
    console.log(`Intento ${attempt}: ${error instanceof Error ? error.message : "falló"}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 60_000));
  }
}

async function downloadCurrent(url: string | undefined): Promise<Uint8Array | undefined> {
  if (!url) return undefined;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
  return response?.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
}

function isRecent(gzip: Uint8Array | undefined): boolean {
  return gzip !== undefined && Date.now() - parsePackage(gzip).generatedAt < RECENT_MS;
}
