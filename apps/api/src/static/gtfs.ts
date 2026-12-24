import { Feed, type StopTime } from "../gtfs/feed.ts";
import { PackageBuilder, type BuildResult } from "./builder.ts";

/** Arma el paquete desde el GTFS oficial. `shape_id` es el `lineVariantId` de la API. */
export function buildFromGtfs(zip: Buffer, now: number): BuildResult {
  const feed = new Feed(zip);
  const builder = new PackageBuilder();
  const services = new Map<string, number>();
  const byShape = new Map<string, string[]>();
  for (const trip of feed.trips.values()) {
    if (!trip.shape) continue;
    const list = byShape.get(trip.shape) ?? [];
    list.push(trip.id);
    byShape.set(trip.shape, list);
  }
  const shapes = feed.shapes(new Set(byShape.keys()));
  const times = feed.stopTimes(new Set(feed.trips.keys()));
  let lostTrips = 0;

  for (const [shape, tripIds] of byShape) {
    const points = shapes.get(shape);
    // El viaje con más paradas define el recorrido; los demás tienen que ser un tramo continuo de él.
    const longest = tripIds.reduce<StopTime[]>((best, id) => {
      const list = times.get(id) ?? [];
      return list.length > best.length ? list : best;
    }, []);
    if (!points || points.length < 2 || longest.length < 2 || longest.some((s) => !feed.stops.has(s.stop))) {
      lostTrips += tripIds.length;
      continue;
    }
    const sample = feed.trips.get(tripIds[0]!)!;
    const pattern = longest.map((s) => s.stop);
    const line = feed.routes.get(sample.route) ?? "";
    const destination = sample.headsign || feed.stops.get(pattern.at(-1)!)!.name;
    const variant = builder.addVariant(shape, line, destination, pattern.map((id) => ({ id, ...feed.stops.get(id)! })), points);
    for (const id of tripIds) {
      const list = times.get(id) ?? [];
      const first = findRun(pattern, list.map((s) => s.stop));
      if (first < 0 || list.some((s) => Number.isNaN(s.arrival))) {
        lostTrips++;
        continue;
      }
      const { service } = feed.trips.get(id)!;
      if (!services.has(service)) services.set(service, services.size);
      // La primera parada vale por su salida; las demás, por su llegada.
      builder.addTrip(variant, services.get(service)!, first, list.map((s, i) => (i === 0 ? s.departure : s.arrival)));
    }
  }

  const exceptions = new Set(feed.calendar.exceptionDates());
  const { start, end } = feed.validity;
  const data = builder.finish("gtfs", now, (date) => {
    if (!exceptions.has(date) && (date < start || date > end)) return undefined;
    return [...services].filter(([service]) => feed.calendar.runs(service, date)).map(([, index]) => index);
  }, (date) => exceptions.has(date));
  return { data, warnings: lostTrips ? [`${lostTrips} viajes sin recorrido utilizable`] : [] };
}

function findRun(pattern: string[], stops: string[]): number {
  if (stops.length === 0) return -1;
  for (let first = 0; first + stops.length <= pattern.length; first++) {
    if (stops.every((stop, i) => pattern[first + i] === stop)) return first;
  }
  return -1;
}
