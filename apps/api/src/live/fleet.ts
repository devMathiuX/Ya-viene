import type { BusFeature } from "@ya-viene/shared";
import { estimateEta, MAX_POSITION_AGE_MS, PASSED_TOLERANCE_M, type Fix } from "../arrivals/estimate.ts";
import { locateBus, type LngLat } from "../arrivals/path.ts";
import { departureTime } from "../gtfs/calendar.ts";
import { busFeatures, busKey, parseTimestamp, type Vehicle } from "../imm/types.ts";
import type { MatchedTrip, Network } from "../static/network.ts";

const SAME_TRIP_GAP_MS = 10 * 60_000;
/** Cuánto se recuerda un ómnibus que dejó de informar: evita anunciar como teórico uno que ya pasó. */
const MEMORY_MS = 60 * 60_000;
const FIXES_KEPT_MS = 10 * 60_000;
/** A esta distancia del inicio, un ómnibus todavía puede estar esperando la hora de salida. */
const TERMINAL_M = 300;

export interface Tracked {
  id: string;
  line: string;
  variantId: string;
  position: LngLat;
  /**
   * Momento en que se vio esta posición por primera vez. La API pone en `timestamp` la hora de la respuesta,
   * así que la antigüedad se cuenta desde el último cambio de coordenadas.
   */
  at: number;
  departure: string | undefined;
  fixes: Fix[];
  trip: MatchedTrip | undefined;
  features: BusFeature[];
}

/** Última posición conocida de cada ómnibus. Vive en memoria. */
export class Fleet {
  /** Hora de la última respuesta buena. */
  updatedAt: number | null = null;
  readonly #byId = new Map<string, Tracked>();
  readonly #byVariant = new Map<string, Set<Tracked>>();

  update(network: Network, vehicles: Vehicle[], now: number): void {
    this.updatedAt = now;
    for (const vehicle of vehicles) {
      const point = vehicle.location?.coordinates;
      if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || vehicle.lineVariantId == null) continue;
      this.#observe(network, vehicle, [point[0], point[1]], now);
    }
    for (const bus of this.#byId.values()) {
      if (now - bus.at > MEMORY_MS) this.#forget(bus);
    }
  }

  /** Tras cambiar los horarios, los viajes guardados apuntan al paquete anterior. */
  clear(): void {
    this.#byId.clear();
    this.#byVariant.clear();
  }

  onVariant(variantId: string): Iterable<Tracked> {
    return this.#byVariant.get(variantId) ?? [];
  }

  /** Ómnibus de una línea con posición vigente. */
  onLine(line: string, now: number): Tracked[] {
    return [...this.#byId.values()].filter((bus) => bus.line === line && isFresh(bus, now));
  }

  /** Ómnibus con posición vigente. */
  active(now: number): Tracked[] {
    return [...this.#byId.values()].filter((bus) => isFresh(bus, now));
  }

  #observe(network: Network, vehicle: Vehicle, position: LngLat, now: number): void {
    const id = busKey(vehicle.busId);
    const variantId = String(vehicle.lineVariantId);
    const previous = this.#byId.get(id);
    const sameTrip = previous?.variantId === variantId && previous.departure === vehicle.frecuency && now - previous.at < SAME_TRIP_GAP_MS;
    if (sameTrip && previous.position[0] === position[0] && previous.position[1] === position[1]) return;

    const reported = parseTimestamp(vehicle.timestamp ?? "");
    // Una hora futura o ilegible no sirve para medir antigüedad.
    const at = Number.isFinite(reported) && reported <= now ? reported : now;
    if (sameTrip && at <= previous.at) return;
    let bus: Tracked;
    if (sameTrip) {
      bus = previous;
      Object.assign(bus, { position, at });
    } else {
      if (previous) this.#forget(previous);
      bus = {
        id, variantId, position, at, line: String(vehicle.line), departure: vehicle.frecuency, fixes: [], features: busFeatures(vehicle),
        trip: network.matchTrip(variantId, departureTime(vehicle.frecuency, now)),
      };
      this.#byId.set(id, bus);
      let group = this.#byVariant.get(variantId);
      if (!group) this.#byVariant.set(variantId, (group = new Set()));
      group.add(bus);
    }
    const track = network.track(variantId);
    const along = track && locateBus(track.path, position, bus.fixes.at(-1)?.along);
    // Fuera del recorrido (un desvío) no se estima; vuelve a estimarse cuando regresa.
    if (along === undefined) return;
    bus.fixes.push({ at, along });
    while (bus.fixes[0]!.at < at - FIXES_KEPT_MS) bus.fixes.shift();
  }

  #forget(bus: Tracked): void {
    if (this.#byId.get(bus.id) === bus) this.#byId.delete(bus.id);
    this.#byVariant.get(bus.variantId)?.delete(bus);
  }
}

function isFresh(bus: Tracked, now: number): boolean {
  return now - bus.at <= MAX_POSITION_AGE_MS;
}

/** Segundos hasta la parada, o `undefined` si no se puede afirmar nada. */
export function busEta(bus: Tracked, stopAlong: number, now: number): number | undefined {
  // La posición tiene que ser la última: si se fue del recorrido, no se estima desde un punto anterior.
  if (!bus.trip || bus.fixes.at(-1)?.at !== bus.at) return undefined;
  const { profile, start } = bus.trip;
  // El viaje no llega a esa parada, o empieza después.
  if (stopAlong < profile.along[0]! - 1 || stopAlong > profile.along.at(-1)! + 1) return undefined;
  const eta = estimateEta(profile, stopAlong, bus.fixes, now);
  if (eta === undefined || start <= now || bus.fixes.at(-1)!.along > profile.along[0]! + TERMINAL_M) return eta;
  // Todavía no salió: el recorrido empieza a contar desde la hora de salida.
  return Math.max(eta, (start - now) / 1000 + estimateEta(profile, stopAlong, [{ at: now, along: profile.along[0]! }], now)!);
}

export function hasPassed(bus: Tracked, stopAlong: number): boolean {
  const last = bus.fixes.at(-1);
  return last !== undefined && last.along > stopAlong + PASSED_TOLERANCE_M;
}
