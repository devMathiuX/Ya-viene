import type { Arrival } from "@ya-viene/shared";
import type { ArrivalGroup } from "./board.ts";

export interface Wait {
  /** Lo que se ve grande. */
  value: string;
  unit: "min" | undefined;
  /** Para el lector de pantalla. */
  spoken: string;
}

const MINUTE_MS = 60_000;

/** Redondea hacia abajo: mejor llegar un rato antes que perderlo. Desde una hora se muestra la hora del reloj. */
export function formatWait(arrivalAt: number, now: number): Wait {
  const minutes = Math.floor((arrivalAt - now) / MINUTE_MS);
  if (minutes < 1) return { value: "Ya", unit: undefined, spoken: "ya viene" };
  if (minutes < 60) return { value: String(minutes), unit: "min", spoken: minutes === 1 ? "en 1 minuto" : `en ${minutes} minutos` };
  const time = formatTime(arrivalAt);
  return { value: time, unit: undefined, spoken: `a las ${time}` };
}

/** Hora de Uruguay, aunque el teléfono esté en otra zona. */
export function formatTime(ms: number): string {
  return new Date(ms - 3 * 3_600_000).toISOString().slice(11, 16);
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

/** «Portones (Por Utu Cerro)» son dos datos: a dónde va y por dónde. */
export function splitDestination(destination: string): { place: string; via: string | undefined } {
  const [, place, via] = /^(.+?) \(Por (.+)\)$/.exec(destination) ?? [];
  return place && via ? { place, via: `Por ${via}` } : { place: destination, via: undefined };
}

export function describeGroup({ next, later }: ArrivalGroup, now: number): string {
  const describe = ({ type, arrivalAt }: Arrival) => `${formatWait(arrivalAt, now).spoken}, ${type === "live" ? "en vivo" : "horario teórico"}`;
  return [`Línea ${next.line} a ${next.destination}, ${describe(next)}`, ...later.map((arrival) => `Después, ${describe(arrival)}`)].join(". ");
}
