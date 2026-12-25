import { hasApproximateSuburban, hasSpecialSchedule, isSuburban, scheduledPasses, type Arrival, type BusFeature, type LineVehicles, type LiveStatus, type Notice, type StopArrivals } from "@ya-viene/shared";
import { MAX_POSITION_AGE_MS } from "../arrivals/estimate.ts";
import type { Network } from "../static/network.ts";
import { busEta, hasPassed, type Fleet, type Tracked } from "./fleet.ts";

/** Alcanza para mostrar el próximo aun en líneas de poca frecuencia. */
const HORIZON_MS = 3 * 3_600_000;
const PER_DESTINATION = 3;
/** Un ómnibus que no coincide con ningún viaje ocupa el lugar del horario teórico más cercano. */
const UNMATCHED_WINDOW_MS = 10 * 60_000;

export function liveStatus(fleet: Fleet, now: number): LiveStatus {
  if (fleet.updatedAt === null) return "off";
  return now - fleet.updatedAt <= MAX_POSITION_AGE_MS ? "ok" : "stale";
}

/** Próximos arribos de una parada: en vivo si hay un ómnibus en camino, teóricos para el resto. */
export function stopArrivals(network: Network, fleet: Fleet, stopId: string, now: number): StopArrivals | undefined {
  const calls = network.callsAt(stopId);
  if (!calls) return undefined;
  const arrivals: Arrival[] = [];

  for (const { variant, index } of calls) {
    const base = { line: variant.line, variantId: variant.id, destination: variant.destination };
    const stopAlong = network.track(variant.id)?.along[index];
    let passes = scheduledPasses(network.data, variant, index, now, now + HORIZON_MS);
    const live: Arrival[] = [];
    const unmatched: number[] = [];
    for (const bus of stopAlong === undefined ? [] : fleet.onVariant(variant.id)) {
      const eta = busEta(bus, stopAlong!, now);
      const known = bus.trip?.trip;
      // El viaje ya se ve en vivo, o ya pasó: su horario teórico no corresponde.
      if (known !== undefined && (eta !== undefined || hasPassed(bus, stopAlong!))) passes = passes.filter((pass) => pass.trip !== known);
      if (eta === undefined) continue;
      const arrivalAt = Math.round(now + eta * 1000);
      live.push({ type: "live", ...base, arrivalAt, vehicleId: bus.id, positionAt: bus.at, ...features(bus) });
      if (known === undefined) unmatched.push(arrivalAt);
    }
    for (const at of unmatched) {
      const nearest = passes.reduce<(typeof passes)[number] | undefined>((a, b) => (!a || Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a), undefined);
      if (nearest && Math.abs(nearest.at - at) <= UNMATCHED_WINDOW_MS) passes = passes.filter((pass) => pass !== nearest);
    }
    arrivals.push(...live, ...passes.slice(0, PER_DESTINATION).map((pass): Arrival => ({ type: "scheduled", ...base, arrivalAt: pass.at })));
  }

  arrivals.sort((a, b) => a.arrivalAt - b.arrivalAt);
  const counts = new Map<string, number>();
  return {
    stopId,
    generatedAt: now,
    updatedAt: fleet.updatedAt,
    live: liveStatus(fleet, now),
    ...noticeFor(network, arrivals, now),
    arrivals: arrivals.filter(({ line, destination }) => {
      const key = `${line}/${destination}`;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return count <= PER_DESTINATION;
    }),
  };
}

function noticeFor({ data }: Network, arrivals: Arrival[], now: number): { notice?: Notice } {
  if (hasSpecialSchedule(data, now)) return { notice: "special_schedule" };
  return hasApproximateSuburban(data, now) && arrivals.some(({ variantId }) => isSuburban(variantId)) ? { notice: "suburban_approximate" } : {};
}

function features(bus: Tracked): { features?: BusFeature[] } {
  return bus.features.length > 0 ? { features: bus.features } : {};
}

export function lineVehicles(network: Network, fleet: Fleet, line: string, now: number): LineVehicles | undefined {
  if (!network.lines.has(line)) return undefined;
  return {
    line,
    generatedAt: now,
    updatedAt: fleet.updatedAt,
    live: liveStatus(fleet, now),
    vehicles: fleet.onLine(line, now).map((bus) => ({
      id: bus.id,
      variantId: bus.variantId,
      destination: network.variants.get(bus.variantId)?.destination ?? "",
      position: [bus.position[0], bus.position[1]],
      at: bus.at,
      ...features(bus),
    })),
  };
}
