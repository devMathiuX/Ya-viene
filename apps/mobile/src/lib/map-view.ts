import type { Db, Direction, Stop } from "./static-db.ts";
import { directionsOf, stopsOf } from "./static-db.ts";
import type { Point } from "./geo.ts";

/** Hasta dónde llega el mapa guardado en la app. */
const CITY = { west: -56.47, south: -34.95, east: -55.98, north: -34.69 };

export function isInCity({ lng, lat }: Point): boolean {
  return lng > CITY.west && lng < CITY.east && lat > CITY.south && lat < CITY.north;
}

/** El destino con más viajes entre los que pasan por la parada: elegir una línea desde ahí no tiene que mostrar el sentido contrario. */
export function directionThrough(db: Db, line: string, stopId: string): Direction | undefined {
  return directionsOf(db, line).find(({ variantId }) => stopsOf(db, variantId).some(({ id }) => id === stopId));
}

export const toPairs = (stops: readonly Stop[]) => stops.map(({ id, lng, lat }) => ({ id, at: [lng, lat] as [number, number] }));
