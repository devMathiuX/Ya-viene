import type { LineVehicles, StaticVersion, StopArrivals } from "@ya-viene/shared";
import type { Clock } from "./imm/limiter.ts";
import { lineVehicles, liveStatus, stopArrivals } from "./live/board.ts";
import type { Collector } from "./live/collector.ts";
import type { Fleet } from "./live/fleet.ts";
import type { StaticState } from "./static/package.ts";
import { percentile } from "./stats.ts";

const CACHE_MS = 10_000;
const JSON_TYPE = "application/json; charset=utf-8";

export interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string | Uint8Array<ArrayBuffer>;
}

export interface RoutesOptions {
  state: () => StaticState | undefined;
  fleet: Fleet;
  collector: Collector | undefined;
  clock: Clock;
  /** Los datos en vivo son del simulador: cada respuesta lo dice. */
  simulated: boolean;
  /** Milisegundos de las últimas respuestas de arribos, si el servidor los puede medir. */
  latencies?: number[];
  /** ¿Se dejaron de consultar las posiciones a propósito? */
  paused?: (now: number) => boolean;
}

/** Las respuestas de la API propia, sin depender del servidor que las entrega. */
export class Routes {
  readonly #o: RoutesOptions;
  readonly #cache = new Map<string, { until: number; body: string }>();

  constructor(options: RoutesOptions) {
    this.#o = options;
  }

  /** Hay que llamarla cuando cambian los horarios. */
  clearCache(): void {
    this.#cache.clear();
  }

  arrivals(stopId: string): Reply {
    return this.#cached(`stop/${stopId}`, ({ network }, now) => stopArrivals(network, this.#o.fleet, stopId, now));
  }

  vehicles(line: string): Reply {
    return this.#cached(`line/${line}`, ({ network }, now) => lineVehicles(network, this.#o.fleet, line, now));
  }

  staticVersion(): Reply {
    const state = this.#o.state();
    if (!state) return loading();
    const body: StaticVersion = {
      version: state.version, path: `/v1/static/${state.version}.json`, bytes: state.gzip.length, generatedAt: state.network.data.generatedAt,
    };
    return json(200, body, { "cache-control": "public, max-age=300" });
  }

  staticFile(file: string): Reply {
    const state = this.#o.state();
    if (!state || file !== `${state.version}.json`) return notFound();
    return {
      status: 200, body: state.gzip,
      headers: { "content-type": JSON_TYPE, "content-encoding": "gzip", "cache-control": "public, max-age=31536000, immutable" },
    };
  }

  health(): Reply {
    const { fleet, collector, simulated, latencies = [], paused = () => false } = this.#o;
    const state = this.#o.state();
    const now = this.#o.clock.now();
    const live = liveStatus(fleet, now);
    const buses = fleet.active(now);
    const differences = collector?.samples ?? [];
    const seconds = (value: number | undefined) => (value === undefined ? null : Math.round(value));
    return json(state ? 200 : 503, {
      status: !state ? "starting" : collector && live !== "ok" ? "degraded" : "ok",
      simulated,
      live,
      paused: paused(now),
      positionsAgeS: fleet.updatedAt === null ? null : Math.round((now - fleet.updatedAt) / 1000),
      consecutiveFailures: collector?.failures ?? 0,
      externalCallsLastMinute: collector?.limiter.used() ?? 0,
      buses: { active: buses.length, matchedTrip: buses.filter((bus) => bus.trip?.trip).length },
      static: state ? {
        version: state.version, source: state.network.data.source,
        ageHours: Math.round((now - state.network.data.generatedAt) / 360_000) / 10, untrackedVariants: state.network.untracked.length,
      } : null,
      // Contra el anuncio de la Intendencia, no contra el paso real.
      officialDifferenceS: { samples: differences.length, medianAbsolute: seconds(percentile(differences.map(Math.abs), 50)), median: seconds(percentile(differences, 50)) },
      arrivalsLatencyMs: { samples: latencies.length, p95: percentile(latencies, 95) ?? null },
    }, { "cache-control": "no-store" });
  }

  /** Responde desde la caché de 10 s; solo guarda claves que existen, así que no crece sin límite. */
  #cached(key: string, compute: (state: StaticState, now: number) => StopArrivals | LineVehicles | undefined): Reply {
    const state = this.#o.state();
    if (!state) return loading();
    const now = this.#o.clock.now();
    let entry = this.#cache.get(key);
    if (!entry || entry.until <= now) {
      const value = compute(state, now);
      if (!value) return notFound();
      entry = { until: now + CACHE_MS, body: JSON.stringify(this.#o.simulated ? { ...value, simulated: true } : value) };
      this.#cache.set(key, entry);
    }
    return {
      status: 200, body: entry.body,
      headers: { "content-type": JSON_TYPE, "cache-control": `public, max-age=${Math.ceil((entry.until - now) / 1000)}` },
    };
  }
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Reply {
  return { status, headers: { "content-type": JSON_TYPE, ...headers }, body: JSON.stringify(body) };
}

export function notFound(): Reply {
  return json(404, { error: "No existe" });
}

function loading(): Reply {
  return json(503, { error: "Cargando horarios" }, { "retry-after": "10" });
}
