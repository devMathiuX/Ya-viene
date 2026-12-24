import { formatDistance, formatTime, splitDestination } from "./format.ts";
import type { Badge, Journey, Network, RideLeg, WalkLeg } from "./planner.ts";

/** Menos que esto es cruzar la calle: no se cuenta como un paso. */
const TINY_WALK_M = 40;

export const BADGES: Record<Badge, string> = { fastest: "Llega antes", fewest: "Menos transbordos", walk: "Caminás menos" };

export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

/** Se cuenta entre las horas que se muestran, sin segundos: si no, de 15:31 a 15:58 podría decir 26 minutos. */
export function durationOf({ leaveAt, arriveAt }: Journey): string {
  return formatDuration((Math.floor(arriveAt / 60_000) - Math.floor(leaveAt / 60_000)) * 60_000);
}

/** Minutos caminando, para los tramos: nunca cero. */
export function walkMinutes({ leaveAt, arriveAt }: WalkLeg): number {
  return Math.max(1, Math.floor(arriveAt / 60_000) - Math.floor(leaveAt / 60_000));
}

export function isTiny(leg: WalkLeg): boolean {
  return leg.meters < TINY_WALK_M;
}

export function describeTransfers(rides: number): string {
  return rides === 0 ? "Caminando" : rides === 1 ? "Sin transbordos" : rides === 2 ? "1 transbordo" : `${rides - 1} transbordos`;
}

export function lineOf(network: Network, leg: RideLeg): string {
  return network.variants[leg.variant]!.line;
}

/** Las líneas que sirven para un tramo, con la elegida primero. */
export function linesText(network: Network, leg: RideLeg, max = 4): string {
  const extra = leg.also.length - max;
  return leg.also.length === 0 ? "" : `También ${leg.also.slice(0, max).join(", ")}${extra > 0 ? ` y ${extra} más` : ""}`;
}

/** Todo el trayecto en una frase, para el lector de pantalla. */
export function describeJourney(network: Network, journey: Journey, badges: Badge[]): string {
  const lines = journey.legs.flatMap((leg) => (leg.kind === "ride" ? [`línea ${lineOf(network, leg)}`] : []));
  return [
    ...badges.map((badge) => BADGES[badge]),
    `${durationOf(journey)}, salís a las ${formatTime(journey.leaveAt)} y llegás a las ${formatTime(journey.arriveAt)}`,
    lines.length ? lines.join(" y después ") : "Caminando",
    ...(journey.rides > 1 ? [describeTransfers(journey.rides)] : []),
    `${formatDistance(journey.walkMeters)} a pie`,
  ].join(". ");
}

export interface Step {
  key: string;
  kind: "walk" | "ride" | "arrive";
  time: string;
  title: string;
  detail: string;
  leg?: RideLeg;
}

/** El trayecto paso a paso. */
export function stepsOf(network: Network, { legs, arriveAt }: Journey, destination: string): Step[] {
  const stopName = (stop: number) => network.stops[stop]!.name;
  const steps: Step[] = [];
  legs.forEach((leg, i) => {
    if (leg.kind === "walk") {
      if (isTiny(leg) && legs.length > 1) return;
      const target = leg.to === undefined ? destination : `la parada ${stopName(leg.to)}`;
      steps.push({ key: `${i}`, kind: "walk", time: formatTime(leg.leaveAt), title: `Caminá hasta ${target}`, detail: `${formatDistance(leg.meters)} · ${walkMinutes(leg)} min` });
      return;
    }
    const { line, destination: towards } = network.variants[leg.variant]!;
    const count = leg.alight - leg.board;
    steps.push({
      key: `${i}`, kind: "ride", time: formatTime(leg.boardAt), leg, title: `Tomá el ${line} a ${splitDestination(towards).place}`,
      detail: `Bajate a las ${formatTime(leg.alightAt)} en ${stopName(leg.to)}, ${count === 1 ? "la próxima parada" : `${count} paradas después`}`,
    });
  });
  steps.push({ key: "fin", kind: "arrive", time: formatTime(arriveAt), title: `Llegás a ${destination}`, detail: "" });
  return steps;
}
