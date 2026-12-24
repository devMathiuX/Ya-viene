import type { Profile } from "../arrivals/estimate.ts";
import { locateStops, Path, type LngLat } from "../arrivals/path.ts";
import { dayStart, departureTime } from "../gtfs/calendar.ts";
import type { Feed, StopTime, Trip } from "../gtfs/feed.ts";
import type { VariantInfo } from "./comparar.ts";

/** Recorridos y horarios de las variantes pedidas, listos para consultar por parada. */
export class VariantIndex {
  readonly #feed: Feed;
  readonly #times: Map<string, StopTime[]>;
  readonly #variants: { shape: string; path: Path; trips: Trip[]; located: Map<string, number[] | undefined> }[] = [];

  constructor(feed: Feed, wanted: Set<string>) {
    this.#feed = feed;
    const trips = [...feed.trips.values()].filter((trip) => wanted.has(trip.shape));
    this.#times = feed.stopTimes(new Set(trips.map((trip) => trip.id)));
    for (const [shape, points] of feed.shapes(wanted)) {
      const own = trips.filter((trip) => trip.shape === shape);
      this.#variants.push({ shape, path: new Path(points), trips: own, located: new Map() });
    }
  }

  at(stop: string): Map<string, VariantInfo> {
    const found = new Map<string, VariantInfo>();
    for (const variant of this.#variants) {
      const alongOf = (list: StopTime[]) => this.#locate(variant, list);
      const trips = variant.trips.filter((trip) => this.#times.get(trip.id)?.some((t) => t.stop === stop));
      const sample = trips.map((trip) => this.#times.get(trip.id)!).find((list) => alongOf(list));
      if (!sample) continue;
      const stopAlong = alongOf(sample)![sample.findIndex((t) => t.stop === stop)]!;
      found.set(variant.shape, {
        path: variant.path,
        stopAlong,
        profile: (departure, at) => pickProfile(this.#feed, trips, this.#times, alongOf, departure, at),
      });
    }
    return found;
  }

  #locate(variant: { path: Path; located: Map<string, number[] | undefined> }, list: StopTime[]): number[] | undefined {
    const key = list.map((t) => t.stop).join(",");
    if (!variant.located.has(key)) {
      const stops = list.map((t) => this.#feed.stops.get(t.stop)?.point).filter((p): p is LngLat => p !== undefined);
      variant.located.set(key, stops.length === list.length ? locateStops(variant.path, stops) : undefined);
    }
    return variant.located.get(key);
  }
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
