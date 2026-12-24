import type { LineVehicle, LineVehicles } from "@ya-viene/shared";
import { clockOffset, FRESH_MS } from "./board.ts";

export interface ReceivedVehicles {
  response: LineVehicles;
  /** Hora del teléfono al recibir la respuesta. */
  receivedAt: number;
}

export interface LiveBuses {
  /** `ok`: posiciones al día. `none`: no hay datos en vivo, así que no se sabe si hay ómnibus. */
  status: "ok" | "none";
  buses: LineVehicle[];
  /** Hora corregida, para decir de cuándo es cada posición. */
  now: number;
  simulated: boolean;
}

/** Los ómnibus de una línea que se pueden mostrar como «en vivo». Lo viejo se saca del mapa: ya no está ahí. */
export function resolveVehicles(received: ReceivedVehicles | undefined, destination: string, phoneNow: number): LiveBuses | undefined {
  if (!received) return undefined;
  const { response } = received;
  const now = phoneNow + clockOffset(received);
  const simulated = response.simulated === true;
  if (response.live !== "ok" || Math.abs(phoneNow - received.receivedAt) > FRESH_MS) return { status: "none", buses: [], now, simulated };
  return { status: "ok", now, simulated, buses: response.vehicles.filter((bus) => bus.destination === destination && now - bus.at <= FRESH_MS) };
}

export function describeAge(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 5_000) * 5);
  return seconds < 5 ? "Posición de recién" : `Posición de hace ${seconds} s`;
}
