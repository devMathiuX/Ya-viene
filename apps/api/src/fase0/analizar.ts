/**
 * Compara los arribos registrados con los anuncios de la Intendencia y con el cálculo propio.
 *   npm run fase0:analizar -- --registro datos/registro-3991-....jsonl
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { Profile } from "../arrivals/estimate.ts";
import { locateStops, Path, type LngLat } from "../arrivals/path.ts";
import { dayStart, departureTime } from "../gtfs/calendar.ts";
import { Feed, type StopTime, type Trip } from "../gtfs/feed.ts";
import { compare, summarize, verdict, type LogRow, type VariantInfo } from "./comparar.ts";
import { DATA_DIR, fail, save } from "./comun.ts";

function buildVariants(feed: Feed, stop: string, wanted: Set<string>): Map<string, VariantInfo> {
  const trips = [...feed.trips.values()].filter((trip) => wanted.has(trip.shape));
  const times = feed.stopTimes(new Set(trips.map((trip) => trip.id)));
  const variants = new Map<string, VariantInfo>();
  for (const [shape, points] of feed.shapes(wanted)) {
    const path = new Path(points);
    const own = trips.filter((trip) => trip.shape === shape && times.get(trip.id)?.some((t) => t.stop === stop));
    const located = new Map<string, number[] | undefined>();
    const alongOf = (list: StopTime[]): number[] | undefined => {
      const key = list.map((t) => t.stop).join(",");
      if (!located.has(key)) {
        const stops = list.map((t) => feed.stops.get(t.stop)?.point).filter((p): p is LngLat => p !== undefined);
        located.set(key, stops.length === list.length ? locateStops(path, stops) : undefined);
      }
      return located.get(key);
    };
    const sample = own.map((trip) => times.get(trip.id)!).find((list) => alongOf(list));
    if (!sample) continue;
    const stopAlong = alongOf(sample)![sample.findIndex((t) => t.stop === stop)]!;
    variants.set(shape, { path, stopAlong, profile: (departure, at) => pickProfile(feed, own, times, alongOf, departure, at) });
  }
  return variants;
}

/** Horario del viaje cuya salida está más cerca de la que informa el ómnibus. */
function pickProfile(
  feed: Feed,
  trips: Trip[],
  times: Map<string, StopTime[]>,
  alongOf: (list: StopTime[]) => number[] | undefined,
  departure: string | undefined,
  at: number,
): Profile | undefined {
  let best: { gap: number; profile: Profile } | undefined;
  const announced = departureTime(departure, at);
  for (const date of feed.calendar.serviceDates(at)) {
    const start = dayStart(date);
    for (const trip of trips) {
      if (!feed.calendar.runs(trip.service, date)) continue;
      const list = times.get(trip.id)!;
      const gap = Math.abs(start + list[0]!.departure * 1000 - announced);
      if (best && gap >= best.gap) continue;
      const along = alongOf(list);
      if (along) best = { gap, profile: { along, seconds: list.map((t) => t.arrival) } };
    }
  }
  return best?.profile;
}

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
  const result = compare(rows, buildVariants(new Feed(readFileSync(values.gtfs)), stop, wanted));

  const intendencia = summarize(result.predictions.filter((p) => p.source === "intendencia"));
  const propio = summarize(result.predictions.filter((p) => p.source === "propio"));
  const report = {
    parada: stop,
    desde: new Date(rows[0]!.at).toISOString(),
    hasta: new Date(rows.at(-1)!.at).toISOString(),
    arribosObservados: result.arrivals,
    antiguedadPosicionesS: result.ageS,
    anunciosSinEstimacion: result.emptyEta,
    anunciosSinVerificar: result.unverified,
    intendencia: { ...intendencia, veredicto: verdict(intendencia) },
    propio: { ...propio, veredicto: verdict(propio) },
    erroresDeConexion: rows.filter((row) => row.kind === "error").length,
  };
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nGuardado en ${save(`comparacion-${stop}-${rows[0]!.at}.json`, JSON.stringify(report, null, 2))}`);
}

try { main(); } catch (error) { fail(error); }
