import { DAY_MS, dayStart, localDate } from "./calendar.ts";

/** Paradas, recorridos y horarios. El servidor lo calcula y la app lo guarda para funcionar sin conexión. */
export interface StaticPackage {
  format: 2;
  source: "gtfs" | "open-data";
  generatedAt: number;
  stops: { id: string; name: string; lng: number; lat: number }[];
  variants: StaticVariant[];
  /** Segundos entre paradas consecutivas. Muchos viajes comparten el mismo perfil. */
  profiles: number[][];
  /** Servicios que corren cada fecha (AAAAMMDD). Una fecha ausente no tiene dato. */
  days: Record<string, number[]>;
  /**
   * Fechas con horario especial no publicado: entre esos dos segundos del día (el final no incluido) el horario
   * teórico es una aproximación y hay que avisarlo.
   */
  special: Record<string, [from: number, to: number]>;
  /** Servicios suburbanos que cada fecha corren con un horario que no es seguro: un feriado, o uno que ya venció. */
  approximate?: Record<string, number[]>;
  /** Último día (AAAAMMDD) que cubre el horario suburbano publicado. Falta si no hay suburbanos. */
  suburbanUntil?: string;
}

/** Las paradas y los recorridos suburbanos son del Ministerio de Transporte: llevan esta letra para no chocar con los números del STM. */
export const SUBURBAN_PREFIX = "m";

/** Sirve para el `id` de una parada o de un recorrido. Las líneas suburbanas no informan dónde está cada ómnibus. */
export function isSuburban(id: string): boolean {
  return id.startsWith(SUBURBAN_PREFIX);
}

/** ¿Es aproximado el horario suburbano de ese día? */
export function hasApproximateSuburban(data: Pick<StaticPackage, "approximate">, at: number): boolean {
  return Boolean(data.approximate?.[localDate(at)]?.length);
}

export interface StaticVariant {
  /** `lineVariantId` de la API, igual al `shape_id` del GTFS. En los suburbanos, `m` y la variante del Ministerio. */
  id: string;
  line: string;
  destination: string;
  /** Índices en `stops`, en orden de recorrido. */
  stops: number[];
  /** Polilínea codificada con 5 decimales. */
  shape: string;
  /** Grupos de 4 números: servicio, segundo de salida, posición de la primera parada, perfil. */
  trips: number[];
}

export const TRIP_FIELDS = 4;

export interface ScheduledPass {
  /** Identifica al viaje dentro de su variante: fecha y posición en `trips`. */
  trip: string;
  at: number;
}

/**
 * Pasadas teóricas de una variante por su parada número `stop`, entre dos momentos (ambos inclusive).
 * Mira también el día anterior, porque un viaje de las 25:10 pertenece a esa fecha.
 */
export function scheduledPasses(data: StaticPackage, variant: StaticVariant, stop: number, from: number, to: number): ScheduledPass[] {
  const found: ScheduledPass[] = [];
  for (let day = dayStart(localDate(from)) - DAY_MS; day <= to; day += DAY_MS) {
    const date = localDate(day);
    if (!data.days[date]) continue;
    const { trips } = variant;
    for (let i = 0; i < trips.length; i += TRIP_FIELDS) {
      const start = trips[i + 1]!;
      const first = trips[i + 2]!;
      if (stop < first || tripStatus(data, date, trips[i]!, start) === "no") continue;
      // Un viaje no dura más de 6 horas: evita sumar el perfil de los que quedan lejos.
      if (day + start * 1000 > to || day + (start + 6 * 3600) * 1000 < from) continue;
      const profile = data.profiles[trips[i + 3]!]!;
      if (stop - first > profile.length) continue;
      let seconds = start;
      for (let s = 0; s < stop - first; s++) seconds += profile[s]!;
      const at = day + seconds * 1000;
      if (at >= from && at <= to) found.push({ trip: `${date}/${i}`, at });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** `estimated`: ese día rige un horario que no se conoce, y el viaje es lo más parecido que hay. */
export type TripStatus = "no" | "estimated" | "scheduled";

/** ¿Corre ese día un viaje de ese servicio que sale a los `start` segundos? */
export function tripStatus(data: Pick<StaticPackage, "days" | "special" | "approximate">, date: string, service: number, start: number): TripStatus {
  if (!data.days[date]?.includes(service)) return "no";
  if (data.approximate?.[date]?.includes(service)) return "estimated";
  const [from, to] = data.special[date] ?? [0, 0];
  return start >= from && start < to ? "estimated" : "scheduled";
}

/** ¿Rige en ese momento un horario especial que no se conoce? */
export function hasSpecialSchedule(data: Pick<StaticPackage, "special">, at: number): boolean {
  const date = localDate(at);
  const seconds = (at - dayStart(date)) / 1000;
  const [from, to] = data.special[date] ?? [0, 0];
  return seconds >= from && seconds < to;
}

export function encodePolyline(points: readonly (readonly [number, number])[]): string {
  let out = "";
  let lat = 0;
  let lng = 0;
  const write = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1;
    for (; value >= 0x20; value >>= 5) out += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
    out += String.fromCharCode(value + 63);
  };
  for (const [x, y] of points) {
    const nextLat = Math.round(y * 1e5);
    const nextLng = Math.round(x * 1e5);
    write(nextLat - lat);
    write(nextLng - lng);
    lat = nextLat;
    lng = nextLng;
  }
  return out;
}

/** Devuelve puntos [longitud, latitud]. */
export function decodePolyline(text: string): [number, number][] {
  const points: [number, number][] = [];
  let at = 0;
  let lat = 0;
  let lng = 0;
  const read = () => {
    let value = 0;
    for (let shift = 0; ; shift += 5) {
      const chunk = text.charCodeAt(at++) - 63;
      value |= (chunk & 0x1f) << shift;
      if (chunk < 0x20) return value & 1 ? ~(value >> 1) : value >> 1;
    }
  };
  while (at < text.length) {
    lat += read();
    lng += read();
    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}
