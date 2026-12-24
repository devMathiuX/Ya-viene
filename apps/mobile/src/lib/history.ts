import { pick, type Place } from "./place.ts";

/** Algo que se hizo una o más veces. */
interface Visit {
  count: number;
  lastAt: number;
}

export interface Trip extends Visit {
  to: Place;
  /** `undefined`: desde donde estaba el teléfono. Esa ubicación no se guarda. */
  from?: Place;
}

export interface StopVisit extends Visit {
  stopId: string;
  stopName: string;
}

const MAX_KEPT = 40;
/** Volver a abrir lo mismo enseguida cuenta como una sola vez. */
const SAME_VISIT_MS = 30 * 60_000;
/** Desde cuántas veces un viaje es frecuente. */
const FREQUENT = 2;

/** Dos búsquedas del mismo lugar pueden diferir en unos metros. */
export function isSamePlace(a: Place | undefined, b: Place | undefined): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.lat - b.lat) < 0.0003 && Math.abs(a.lng - b.lng) < 0.0003;
}

/** Pone primero lo más reciente y olvida lo más viejo. */
function remember<T extends Visit>(list: T[], same: (item: T) => boolean, item: Omit<T, keyof Visit>, now: number): T[] {
  const known = list.find(same);
  const count = known ? known.count + (now - known.lastAt < SAME_VISIT_MS ? 0 : 1) : 1;
  return [{ ...item, count, lastAt: now } as T, ...list.filter((other) => other !== known)].slice(0, MAX_KEPT);
}

export function addTrip(list: Trip[], to: Place, from: Place | undefined, now: number): Trip[] {
  return remember(list, (trip) => isSamePlace(trip.to, to) && isSamePlace(trip.from, from), { to: pick(to), ...(from ? { from: pick(from) } : {}) }, now);
}

export function addStopVisit(list: StopVisit[], stopId: string, stopName: string, now: number): StopVisit[] {
  return remember(list, (visit) => visit.stopId === stopId, { stopId, stopName }, now);
}

function byCount(a: Visit, b: Visit): number {
  return b.count - a.count || b.lastAt - a.lastAt;
}

/** Los más repetidos, y aparte los últimos que no están entre esos. */
export function splitTrips(trips: Trip[], max: number): { frequent: Trip[]; recent: Trip[] } {
  const frequent = trips.filter(({ count }) => count >= FREQUENT).sort(byCount).slice(0, max);
  const recent = trips.filter((trip) => !frequent.includes(trip)).sort((a, b) => b.lastAt - a.lastAt).slice(0, max);
  return { frequent, recent };
}

export function mostViewed(visits: StopVisit[], hidden: string[], max: number): StopVisit[] {
  return visits.filter(({ stopId }) => !hidden.includes(stopId)).sort(byCount).slice(0, max);
}

export function parseTrips(text: string | null): Trip[] {
  return parseList(text, (item) => isVisit(item) && isPlace(item.to) && (item.from === undefined || isPlace(item.from)));
}

export function parseStopVisits(text: string | null): StopVisit[] {
  return parseList(text, (item) => isVisit(item) && typeof item.stopId === "string" && typeof item.stopName === "string");
}

type Fields = Record<string, unknown>;

/** Lo que esté dañado se descarta, sin perder el resto. */
export function parseList<T>(text: string | null, isValid: (item: Fields) => boolean): T[] {
  if (!text) return [];
  try {
    const list: unknown = JSON.parse(text);
    return Array.isArray(list) ? list.filter((item) => typeof item === "object" && item !== null && isValid(item)) as T[] : [];
  } catch {
    return [];
  }
}

export function isPlace(value: unknown): value is Place {
  if (typeof value !== "object" || value === null) return false;
  const { name, detail, lng, lat } = value as Fields;
  return typeof name === "string" && (detail === undefined || typeof detail === "string") && Number.isFinite(lng) && Number.isFinite(lat);
}

function isVisit(item: Fields): boolean {
  return Number.isFinite(item.count) && Number.isFinite(item.lastAt);
}
