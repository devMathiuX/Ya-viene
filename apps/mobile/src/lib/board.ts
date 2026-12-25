import { DAY_MS, dayStart, hasApproximateSuburban, hasSpecialSchedule, isSuburban, localDate, scheduledPasses, type Arrival, type StopArrivals } from "@ya-viene/shared";
import type { StopSchedule } from "./static-db.ts";

/** Igual que el servidor: hasta 3 por línea y destino, en 3 horas. */
const HORIZON_MS = 3 * 3_600_000;
const PER_DESTINATION = 3;
/** Pasado este tiempo, lo que dijo el servidor deja de valer como dato en vivo. */
export const FRESH_MS = 90_000;
/** Diferencia de reloj que se tolera: una menor puede ser demora de la red. */
const CLOCK_TOLERANCE_MS = 60_000;

export interface Received {
  response: StopArrivals;
  /** Hora del teléfono al recibir la respuesta. */
  receivedAt: number;
}

/** De dónde sale lo que se muestra: del servidor al día o del horario guardado en el teléfono. */
export type BoardSource = "server" | "phone";

export interface Board {
  source: BoardSource;
  arrivals: Arrival[];
  /** Hora corregida: con ella se cuentan los minutos. */
  now: number;
  /** Hora de los datos del servidor: la de las posiciones, si las hay. */
  updatedAt: number | undefined;
  special: boolean;
  /** Se muestran suburbanos y su horario de hoy es aproximado. */
  suburbanApproximate: boolean;
  /** El servidor respondió, pero no tiene posiciones al día. */
  withoutLive: boolean;
  simulated: boolean;
}

export function clockOffset({ response, receivedAt }: { response: { generatedAt: number }; receivedAt: number }): number {
  const offset = response.generatedAt - receivedAt;
  return Math.abs(offset) > CLOCK_TOLERANCE_MS ? offset : 0;
}

/** Próximos arribos con lo mejor que haya. Sin una respuesta reciente nunca se muestra un dato como «en vivo». */
export function resolveBoard(received: Received | undefined, schedule: StopSchedule | undefined, phoneNow: number): Board | undefined {
  const now = phoneNow + (received ? clockOffset(received) : 0);
  if (received && Math.abs(phoneNow - received.receivedAt) <= FRESH_MS) {
    const { response } = received;
    return {
      source: "server", now, updatedAt: response.live === "ok" && response.updatedAt !== null ? response.updatedAt : response.generatedAt,
      arrivals: response.arrivals.filter((arrival) => arrival.arrivalAt > now - 30_000),
      special: response.notice === "special_schedule", suburbanApproximate: response.notice === "suburban_approximate", withoutLive: response.live !== "ok", simulated: response.simulated === true,
    };
  }
  if (!schedule) return undefined;
  const arrivals = scheduledArrivals(schedule, now);
  const special = hasSpecialSchedule(schedule.data, now);
  return {
    source: "phone", now, updatedAt: undefined, arrivals, special, withoutLive: true, simulated: false,
    suburbanApproximate: !special && hasApproximateSuburban(schedule.data, now) && arrivals.some(({ variantId }) => isSuburban(variantId)),
  };
}

export function scheduledArrivals({ data, calls }: StopSchedule, now: number): Arrival[] {
  const arrivals = calls.flatMap(({ variant, index }) =>
    scheduledPasses(data, variant, index, now, now + HORIZON_MS).map((pass): Arrival => ({
      type: "scheduled", line: variant.line, variantId: variant.id, destination: variant.destination, arrivalAt: pass.at,
    })),
  ).sort((a, b) => a.arrivalAt - b.arrivalAt);
  const counts = new Map<string, number>();
  return arrivals.filter(({ line, destination }) => {
    const key = `${line}/${destination}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= PER_DESTINATION;
  });
}

/** El paquete guardado ya no cubre hoy: hace falta conexión para renovarlo. */
export function isExpired({ data }: StopSchedule, now: number): boolean {
  return Object.keys(data.days).every((date) => dayStart(date) + DAY_MS <= dayStart(localDate(now)));
}

export function onlyLines(arrivals: Arrival[], lines: readonly string[] | undefined): Arrival[] {
  return lines ? arrivals.filter(({ line }) => lines.includes(line)) : arrivals;
}

/** Los arribos de una línea al mismo destino: el próximo y los que siguen. */
export interface ArrivalGroup {
  next: Arrival;
  later: Arrival[];
}

/** Una fila por línea y destino, ordenadas por el próximo que llega. */
export function groupArrivals(arrivals: Arrival[]): ArrivalGroup[] {
  const groups = new Map<string, ArrivalGroup>();
  for (const arrival of arrivals) {
    const key = `${arrival.line}/${arrival.destination}`;
    const group = groups.get(key);
    if (group) group.later.push(arrival);
    else groups.set(key, { next: arrival, later: [] });
  }
  return [...groups.values()];
}
