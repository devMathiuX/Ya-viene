import { DAY_MS, dayStart, decodePolyline, isSuburban, localDate, TRIP_FIELDS, type StaticPackage, type StaticVariant } from "@ya-viene/shared";
import type { Profile } from "../arrivals/estimate.ts";
import { locateStops, Path, type LngLat } from "../arrivals/path.ts";

/** Tolerancia entre la salida que informa la API y la del horario: no siempre redondean igual. */
const DEPARTURE_TOLERANCE_MS = 10 * 60_000;

export interface VariantTrack {
  path: Path;
  /** Metros recorridos en cada parada. */
  along: number[];
}

export interface StopCall {
  variant: StaticVariant;
  /** Posición de la parada en el recorrido. */
  index: number;
}

export interface MatchedTrip {
  /** Igual a `ScheduledPass.trip`. `undefined` si ningún viaje de ese día sale cerca de esa hora. */
  trip: string | undefined;
  /** Salida en milisegundos. */
  start: number;
  profile: Profile;
}

/** El paquete estático con los índices que necesita el cálculo de arribos. */
export class Network {
  readonly data: StaticPackage;
  readonly variants = new Map<string, StaticVariant>();
  readonly lines = new Set<string>();
  /** Variantes cuyas paradas no se pueden ubicar sobre el recorrido: solo tienen horario teórico. */
  readonly untracked: string[] = [];
  readonly #tracks = new Map<string, VariantTrack>();
  readonly #calls = new Map<string, StopCall[]>();

  constructor(data: StaticPackage) {
    this.data = data;
    for (const stop of data.stops) this.#calls.set(stop.id, []);
    for (const variant of data.variants) {
      this.variants.set(variant.id, variant);
      this.lines.add(variant.line);
      // En la última parada nadie sube.
      variant.stops.slice(0, -1).forEach((stop, index) => this.#calls.get(data.stops[stop]!.id)!.push({ variant, index }));
      // Sin posiciones en vivo no hace falta ubicar las paradas sobre el recorrido.
      if (isSuburban(variant.id)) continue;
      const points = decodePolyline(variant.shape);
      const path = points.length > 1 ? new Path(points) : undefined;
      const along = path && locateStops(path, variant.stops.map((i): LngLat => [data.stops[i]!.lng, data.stops[i]!.lat]));
      if (path && along) this.#tracks.set(variant.id, { path, along });
      else this.untracked.push(variant.id);
    }
  }

  /** `undefined` si la parada no existe. */
  callsAt(stopId: string): StopCall[] | undefined {
    return this.#calls.get(stopId);
  }

  track(variantId: string): VariantTrack | undefined {
    return this.#tracks.get(variantId);
  }

  /**
   * Viaje que sale más cerca de `departure`. Si ese día no hay ninguno cerca (un refuerzo, un horario
   * especial), devuelve el perfil del viaje a la hora más parecida, sin identificarlo.
   */
  matchTrip(variantId: string, departure: number): MatchedTrip | undefined {
    const variant = this.variants.get(variantId);
    const track = this.#tracks.get(variantId);
    if (!variant || !track) return undefined;
    const today = dayStart(localDate(departure));
    let best: { gap: number; day: number; at: number } | undefined;
    let similar: { gap: number; at: number } | undefined;
    for (const day of [today, today - DAY_MS]) {
      const services = this.data.days[localDate(day)] ?? [];
      for (let i = 0; i < variant.trips.length; i += TRIP_FIELDS) {
        const gap = Math.abs(day + variant.trips[i + 1]! * 1000 - departure);
        const around = Math.min(gap % DAY_MS, DAY_MS - (gap % DAY_MS));
        if (!similar || around < similar.gap) similar = { gap: around, at: i };
        if (gap <= DEPARTURE_TOLERANCE_MS && services.includes(variant.trips[i]!) && (!best || gap < best.gap)) best = { gap, day, at: i };
      }
    }
    const chosen = best ?? similar;
    if (!chosen) return undefined;
    const profile = this.#profile(variant, track, chosen.at);
    if (!best) return { trip: undefined, start: departure, profile };
    return { trip: `${localDate(best.day)}/${best.at}`, start: best.day + variant.trips[best.at + 1]! * 1000, profile };
  }

  #profile(variant: StaticVariant, track: VariantTrack, trip: number): Profile {
    const first = variant.trips[trip + 2]!;
    const seconds = [0];
    for (const delta of this.data.profiles[variant.trips[trip + 3]!]!) seconds.push(seconds.at(-1)! + delta);
    return { along: track.along.slice(first, first + seconds.length), seconds };
  }
}
