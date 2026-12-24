import { encodePolyline, localDate, dayStart, type StaticPackage, type StaticVariant } from "@ya-viene/shared";
import { distanceM, type LngLat } from "../arrivals/path.ts";

/**
 * Feriados no laborables, con servicio especial o sin servicio, y vísperas con últimas salidas a la tarde.
 * El valor es el segundo del día desde el que el horario común deja de valer. En las fiestas pasadas
 * las salidas empezaron a bajar a las 18, según la prensa.
 */
const SPECIAL_DAYS: Record<string, number> = { "0101": 0, "0501": 0, "0718": 0, "0825": 0, "1225": 0, "1224": 18 * 3600, "1231": 18 * 3600 };

export interface BuildResult {
  data: StaticPackage;
  /** Datos de la fuente que no se pudieron usar. */
  warnings: string[];
}

/** Arma el paquete común a partir de cualquiera de las dos fuentes. */
export class PackageBuilder {
  readonly #stops = new Map<string, number>();
  readonly #stopList: StaticPackage["stops"] = [];
  readonly #variants: StaticVariant[] = [];
  readonly #profiles = new Map<string, number>();
  readonly #profileList: number[][] = [];

  addVariant(id: string, line: string, destination: string, stops: { id: string; name: string; point: LngLat }[], shape: LngLat[]): StaticVariant {
    const variant: StaticVariant = {
      id, line, destination: placeName(destination),
      stops: stops.map((stop) => this.#stop(stop)),
      shape: encodePolyline(simplify(shape)),
      trips: [],
    };
    this.#variants.push(variant);
    return variant;
  }

  /** `times`: segundos desde la medianoche del día de servicio, uno por parada consecutiva desde `first`. */
  addTrip(variant: StaticVariant, service: number, first: number, times: number[]): void {
    const deltas: number[] = [];
    let latest = times[0]!;
    for (const time of times.slice(1)) {
      const next = Math.max(latest, time);
      deltas.push(next - latest);
      latest = next;
    }
    const key = deltas.join();
    let profile = this.#profiles.get(key);
    if (profile === undefined) {
      profile = this.#profileList.push(deltas) - 1;
      this.#profiles.set(key, profile);
    }
    variant.trips.push(service, times[0]!, first, profile);
  }

  /**
   * `runs` dice qué servicios corren cada fecha; `undefined` si la fuente no cubre esa fecha.
   * `knows` dice si la fuente trae el horario especial de una fecha.
   */
  finish(source: StaticPackage["source"], now: number, runs: (date: string) => number[] | undefined, knows: (date: string) => boolean): StaticPackage {
    const days: Record<string, number[]> = {};
    const special: Record<string, number> = {};
    for (const date of coveredDates(now)) {
      const services = runs(date);
      if (services) days[date] = services;
      const cutoff = SPECIAL_DAYS[date.slice(4)];
      if (cutoff !== undefined && !knows(date)) special[date] = cutoff;
    }
    return { format: 1, source, generatedAt: now, stops: this.#stopList, variants: this.#variants, profiles: this.#profileList, days, special };
  }

  #stop({ id, name, point }: { id: string; name: string; point: LngLat }): number {
    let index = this.#stops.get(id);
    if (index === undefined) {
      index = this.#stopList.push({ id, name: placeName(name), lng: round5(point[0]), lat: round5(point[1]) }) - 1;
      this.#stops.set(id, index);
    }
    return index;
  }
}

/** Desde el último día del mes pasado hasta fin del mes que viene: así el paquete no cambia de versión cada día. */
function coveredDates(now: number): string[] {
  const today = localDate(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(4, 6));
  const dates: string[] = [];
  for (let day = Date.UTC(year, month - 1, 0, 12); day < Date.UTC(year, month + 1, 1); day += 86_400_000) dates.push(localDate(day));
  return dates;
}

/** De lunes (0) a domingo (6). */
export function weekday(date: string): number {
  return (new Date(dayStart(date)).getUTCDay() + 6) % 7;
}

const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

const SMALL_WORDS = new Set(["de", "del", "la", "las", "los", "el", "y", "a", "e"]);

/** "AV DE LAS INSTRUCCIONES y AV GRAL SAN MARTIN" -> "Av de las Instrucciones y Av Gral San Martin" */
export function placeName(value: string): string {
  return value.trim().split(/\s+/).map((word, i) => {
    const lower = word.toLocaleLowerCase("es");
    if (i > 0 && SMALL_WORDS.has(lower)) return lower;
    return lower.replace(/(^|[-./(])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase("es"));
  }).join(" ");
}

/** Douglas-Peucker: saca los puntos que se apartan menos de `tolerance` metros de la línea. */
export function simplify(points: LngLat[], tolerance = 3): LngLat[] {
  const keep = new Set([0, points.length - 1]);
  const pending: [number, number][] = [[0, points.length - 1]];
  for (let range = pending.pop(); range; range = pending.pop()) {
    const [first, last] = range;
    let worst = tolerance;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const offset = segmentOffset(points[i]!, points[first]!, points[last]!);
      if (offset > worst) {
        worst = offset;
        index = i;
      }
    }
    if (index > 0) {
      keep.add(index);
      pending.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

function segmentOffset(p: LngLat, a: LngLat, b: LngLat): number {
  const scale = Math.cos((p[1] * Math.PI) / 180);
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const squared = dx * dx + dy * dy;
  const t = squared === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * scale * dx + (p[1] - a[1]) * dy) / squared));
  return distanceM(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
}
