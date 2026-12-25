import { isSuburban, type Arrival, type BusFeature } from "@ya-viene/shared";
import { isExpired, type ArrivalGroup, type Board } from "./board.ts";
import type { StopSchedule } from "./static-db.ts";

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

/** En el orden en que se muestran. */
const FEATURE_NAMES: Record<BusFeature, string> = { electric: "Eléctrico", air: "Aire acondicionado", low_floor: "Piso bajo", lift: "Plataforma elevadora" };
export const FEATURES = Object.keys(FEATURE_NAMES) as BusFeature[];

export function featureName(feature: BusFeature): string {
  return FEATURE_NAMES[feature];
}

/** Las características de uno o más ómnibus, sin repetir. Un servidor más nuevo puede mandar alguna que esta versión no conoce. */
export function featuresOf(buses: { features?: BusFeature[] }[]): BusFeature[] {
  return FEATURES.filter((feature) => buses.some(({ features }) => features?.includes(feature)));
}

export function describeGroup({ next, later }: ArrivalGroup, now: number): string {
  const describe = ({ type, arrivalAt }: Arrival) => `${formatWait(arrivalAt, now).spoken}, ${type === "live" ? "en vivo" : "horario teórico"}`;
  return [`Línea ${next.line} a ${next.destination}, ${describe(next)}`, ...featuresOf([next]).map(featureName), ...later.map((arrival) => `Después, ${describe(arrival)}`)].join(". ");
}

/** Por qué no se ven datos en vivo, o `undefined` si todo anda bien. */
export function describeProblem(connection: "ok" | "offline" | "down", board: Board | undefined): string | undefined {
  // Con el horario vencido o en un día especial sin servicio conocido puede no haber nada para mostrar.
  const shown = !board || board.arrivals.length === 0 ? "" : board.source === "server" ? " Ves los últimos datos que llegaron." : " Ves el horario teórico guardado en el teléfono.";
  if (connection === "offline") return `Sin conexión.${shown}`;
  if (connection === "down") return `El servidor no responde.${shown}`;
  if (board?.source === "server" && board.withoutLive) return board.arrivals.length === 0 ? "Sin datos en vivo por ahora." : "Sin datos en vivo. Ves el horario teórico.";
  return undefined;
}

export interface EmptyReason {
  kind: "none" | "unknown" | "expired" | "special";
  title: string;
  detail: string;
}

/** Qué decir cuando no hay ningún arribo. No saber no es lo mismo que «no hay ómnibus». */
export function describeEmpty(board: Board | undefined, schedule: StopSchedule | undefined, now: number, line?: string): EmptyReason {
  if (!board) return { kind: "unknown", title: "Sin datos por ahora", detail: "No pudimos averiguar qué ómnibus vienen." };
  if (board.source === "phone" && schedule && isExpired(schedule, now)) {
    return { kind: "expired", title: "Horarios vencidos", detail: "Los horarios guardados ya no sirven para hoy. Conectate para bajar los nuevos." };
  }
  const which = line ? ` de la línea ${line}` : "";
  if (board.special) {
    return board.withoutLive ? { kind: "special", title: "Sin datos por ahora", detail: "Hoy no hay horario publicado y no tenemos datos en vivo." }
      : { kind: "special", title: "Sin ómnibus en vivo", detail: `No hay ómnibus${which} en vivo en camino, y hoy no hay horario publicado.` };
  }
  return { kind: "none", title: "Sin ómnibus por ahora", detail: `No hay ómnibus${which} en las próximas 3 horas.` };
}

/** Las paradas suburbanas tienen un código interno del Ministerio, que nadie ve en la calle: no se muestra. */
export function stopLabel(id: string): string {
  return isSuburban(id) ? "Parada suburbana" : `Parada ${id}`;
}
