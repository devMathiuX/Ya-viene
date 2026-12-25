import type { Db, Direction, Stop } from "./static-db.ts";
import { directionsOf, stopsOf } from "./static-db.ts";
import type { Point } from "./geo.ts";

/** Hasta dónde llega el mapa guardado en la app. */
const AREA = { west: -56.68, south: -34.95, east: -55.36, north: -34.22 };

export function isInArea({ lng, lat }: Point): boolean {
  return lng > AREA.west && lng < AREA.east && lat > AREA.south && lat < AREA.north;
}

/** El destino con más viajes entre los que pasan por la parada: elegir una línea desde ahí no tiene que mostrar el sentido contrario. */
export function directionThrough(db: Db, line: string, stopId: string): Direction | undefined {
  return directionsOf(db, line).find(({ variantId }) => stopsOf(db, variantId).some(({ id }) => id === stopId));
}

export const toPairs = (stops: readonly Stop[]) => stops.map(({ id, lng, lat }) => ({ id, at: [lng, lat] as [number, number] }));
