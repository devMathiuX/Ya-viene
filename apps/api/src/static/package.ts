import { gunzipSync } from "node:zlib";
import type { StaticPackage } from "@ya-viene/shared";
import type { Network } from "./network.ts";

/** Paquete vigente: comprimido, como se entrega, y con los índices para calcular. */
export interface StaticState {
  version: string;
  gzip: Uint8Array<ArrayBuffer>;
  network: Network;
}

export function parsePackage(gzip: Uint8Array): StaticPackage {
  const data = JSON.parse(gunzipSync(gzip).toString("utf8")) as StaticPackage;
  if (data.format !== 2) throw new Error("formato de otra versión");
  return data;
}

export function countTrips(data: StaticPackage): number {
  return data.variants.reduce((sum, variant) => sum + variant.trips.length / 4, 0);
}

/** Una descarga incompleta no puede reemplazar un horario bueno. */
export function assertComplete(next: StaticPackage, previousTrips = 1): void {
  if (countTrips(next) < previousTrips * 0.65) throw new Error("El horario nuevo tiene muchos menos viajes que el anterior: se descarta");
}
