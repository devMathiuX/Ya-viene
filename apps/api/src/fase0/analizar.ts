/**
 * Compara los arribos registrados con los anuncios de la Intendencia y con el cálculo propio.
 *   npm run fase0:analizar -- --registro datos/registro-3991-....jsonl
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Feed } from "../gtfs/feed.ts";
import { compare, summarize, verdict, type LogRow } from "./comparar.ts";
import { DATA_DIR, fail, save } from "./comun.ts";
import { VariantIndex } from "./variantes.ts";

function main(): void {
  const { values } = parseArgs({ options: { registro: { type: "string" }, gtfs: { type: "string", default: join(DATA_DIR, "google_transit.zip") } } });
  if (!values.registro) throw new Error("Indicá el archivo con --registro");
  const rows = readFileSync(values.registro, "utf8").split("\n").filter(Boolean).flatMap((line) => {
    // Un corte puede dejar la última línea incompleta.
    try { return [JSON.parse(line) as LogRow & { stop?: string }]; } catch { return []; }
  });
  const stop = rows.find((row) => row.kind === "inicio")?.stop;
  if (!stop) throw new Error("El registro no indica la parada");
  const wanted = new Set(rows.flatMap((row) => ("buses" in row ? row.buses.map((bus) => String(bus.lineVariantId)) : [])));
  const result = compare(rows, new VariantIndex(new Feed(readFileSync(values.gtfs)), wanted).at(stop));

  const intendencia = summarize(result.predictions.filter((p) => p.source === "intendencia"));
  const propio = summarize(result.predictions.filter((p) => p.source === "propio"));
  const report = {
    parada: stop,
    desde: new Date(rows[0]!.at).toISOString(),
    hasta: new Date(rows.at(-1)!.at).toISOString(),
    arribosObservados: result.arrivals,
    anunciosSinVerificar: result.unverified,
    intendencia: { ...intendencia, veredicto: verdict(intendencia) },
    propio: { ...propio, veredicto: verdict(propio) },
    erroresDeConexion: rows.filter((row) => row.kind === "error").length,
  };
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nGuardado en ${save(`comparacion-${stop}-${rows[0]!.at}.json`, JSON.stringify(report, null, 2))}`);
}

try { main(); } catch (error) { fail(error); }
