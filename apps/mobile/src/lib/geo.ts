import type { Stop } from "./static-db.ts";

export interface Point {
  lng: number;
  lat: number;
}

/** Más lejos que esto no es «cerca»: la persona está fuera de Montevideo o la ubicación falló. */
const MAX_NEARBY_M = 1_500;

/** Distancia en línea recta. En una ciudad alcanza con tomar la Tierra como plana. */
export function distanceM(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

export function nearestStops(stops: readonly Stop[], from: Point, count: number): { stop: Stop; meters: number }[] {
  return stops.map((stop) => ({ stop, meters: distanceM(from, stop) }))
    .filter(({ meters }) => meters <= MAX_NEARBY_M).sort((a, b) => a.meters - b.meters).slice(0, count);
}
