/** Arma los horarios desde los datos abiertos y los deja en un archivo: `node apps/api/src/static/publish.ts salida/horarios.json.gz`. */
import { writeFileSync } from "node:fs";
import { assertComplete, parsePackage } from "./package.ts";
import { runWorker } from "./store.ts";

/** En diciembre de 2026 eran 37.700. Con menos de dos tercios, algo falló en la fuente. */
const USUAL_TRIPS = 37_000;

const [file] = process.argv.slice(2);
if (!file) throw new Error("Falta el archivo de salida");
for (let attempt = 1; ; attempt++) {
  try {
    const built = await runWorker({ now: Date.now(), gtfs: undefined, extraStops: [] });
    assertComplete(parsePackage(built.gzip), USUAL_TRIPS);
    writeFileSync(file, built.gzip);
    console.log(`Horarios ${built.version}, ${built.gzip.length} bytes. ${built.warnings.join(", ")}`);
    break;
  } catch (error) {
    if (attempt === 4) throw error;
    console.log(`Intento ${attempt}: ${error instanceof Error ? error.message : "falló"}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 60_000));
  }
}
