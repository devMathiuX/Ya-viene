import { createServer, type Server } from "node:http";
import { DAY_MS, dayStart, localDate, TRIP_FIELDS } from "@ya-viene/shared";
import { distanceM, type LngLat } from "../arrivals/path.ts";
import type { Clock } from "../imm/limiter.ts";
import type { UpcomingBus, Vehicle } from "../imm/types.ts";
import type { Network } from "../static/network.ts";

/**
 * Simulador de la API de la Intendencia, para probar sin gastar llamadas reales. Los ómnibus son inventados:
 * recorren el horario teórico con atrasos al azar. Sirve para probar el funcionamiento, no la precisión.
 */
export interface Simulator {
  server: Server;
  /** Máximo de llamadas recibidas en 60 s corridos. */
  stats: { calls: number; peakPerMinute: number; rejected: number };
}

const LIMIT = 10;
const TOKEN_S = 300;
/** Cada cuánto cambia la posición que informa un ómnibus. */
const GPS_MS = 20_000;

interface SimBus {
  id: string;
  variantId: string;
  line: string;
  departure: string;
  /** Hora de paso real por cada parada desde `first`. */
  times: number[];
  first: number;
  random: number;
}

export function createSimulator(network: Network, clock: Clock): Simulator {
  const stats = { calls: 0, peakPerMinute: 0, rejected: 0 };
  let recent: number[] = [];
  const tokens = new Map<string, number>();

  const server = createServer((request, response) => {
    const now = clock.now();
    const url = new URL(request.url!, "http://sim");
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
    if (url.pathname === "/__stats") return send(200, stats);

    stats.calls++;
    recent = [...recent.filter((t) => t > now - 60_000), now];
    stats.peakPerMinute = Math.max(stats.peakPerMinute, recent.length);
    if (recent.length > LIMIT) {
      stats.rejected++;
      return send(429, {}, { "retry-after": "30" });
    }
    if (url.pathname === "/token") {
      const token = `sim-${now}`;
      tokens.set(token, now + TOKEN_S * 1000);
      return send(200, { access_token: token, expires_in: TOKEN_S });
    }
    if ((tokens.get(request.headers.authorization?.replace("Bearer ", "") ?? "") ?? 0) < now) return send(401, {});
    if (url.pathname === "/buses") return send(200, vehicles(network, now));
    const stop = /^\/buses\/busstops\/(\d+)\/upcomingbuses$/.exec(url.pathname)?.[1];
    if (stop) return send(200, upcoming(network, stop, (url.searchParams.get("lines") ?? "").split(","), now));
    return send(404, {});
  });
  return { server, stats };
}

function* running(network: Network, now: number, only?: Set<string>): Generator<SimBus> {
  const today = dayStart(localDate(now));
  for (const variant of network.data.variants) {
    if (only && !only.has(variant.line)) continue;
    for (const day of [today - DAY_MS, today]) {
      const services = network.data.days[localDate(day)] ?? [];
      for (let i = 0; i < variant.trips.length; i += TRIP_FIELDS) {
        const start = day + variant.trips[i + 1]! * 1000;
        if (start > now + 5 * 60_000 || start < now - 4 * 3_600_000 || !services.includes(variant.trips[i]!)) continue;
        const random = hash(`${variant.id}/${start}`);
        const pace = 0.9 + 0.4 * random;
        const times = [start + hash(`${start}/${variant.id}`) * 240_000];
        for (const delta of network.data.profiles[variant.trips[i + 3]!]!) times.push(times.at(-1)! + delta * 1000 * pace);
        if (times.at(-1)! < now) continue;
        yield {
          id: `50:${variant.id}${i}`, variantId: variant.id, line: variant.line, times, first: variant.trips[i + 2]!, random,
          departure: new Date(start - 3 * 3_600_000).toISOString().slice(11, 16),
        };
      }
    }
  }
}

function vehicles(network: Network, now: number): Vehicle[] {
  const list: Vehicle[] = [];
  for (const bus of running(network, now)) {
    // Uno de cada treinta no transmite.
    if (bus.random < 1 / 30) continue;
    const seen = now - ((now + bus.random * GPS_MS) % GPS_MS);
    const { path, along } = network.track(bus.variantId)!;
    let i = 1;
    while (i < bus.times.length - 1 && bus.times[i]! < seen) i++;
    const [from, to] = [bus.times[i - 1]!, bus.times[i]!];
    const part = to > from ? Math.min(1, Math.max(0, (seen - from) / (to - from))) : 1;
    const meters = along[bus.first + i - 1]! + part * (along[bus.first + i]! - along[bus.first + i - 1]!);
    list.push({
      busId: `bus:${bus.id}`, line: bus.line, lineVariantId: Number(bus.variantId), frecuency: bus.departure, subsystemId: 1,
      // Como la API real: la hora de la respuesta, no la de la posición.
      timestamp: `${new Date(now - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`,
      location: { type: "Point", coordinates: pointAt(path.points, meters) },
      ...equipment(hash(`equipo/${bus.id}`)),
    });
  }
  return list;
}

/** Proporciones parecidas a las que se vieron en la API real. */
function equipment(random: number): Pick<Vehicle, "access" | "thermalConfort" | "emissions"> {
  if (random < 0.07) return { access: "PISO BAJO", thermalConfort: "Aire Acondicionado", emissions: "Cero emisiones" };
  if (random < 0.45) return { access: "PISO BAJO", thermalConfort: "Aire Acondicionado", emissions: "Euro V" };
  if (random < 0.52) return { access: "PLATAFORMA ELEVADORA", thermalConfort: "Sin datos", emissions: "Euro III" };
  if (random < 0.54) return { access: "Sin datos", thermalConfort: "Sin datos", emissions: "Sin datos" };
  return { access: "COMÚN", thermalConfort: "Sin datos", emissions: "Euro III" };
}

function upcoming(network: Network, stopId: string, lines: string[], now: number): UpcomingBus[] {
  const calls = network.callsAt(stopId) ?? [];
  const list: UpcomingBus[] = [];
  for (const bus of running(network, now, new Set(lines))) {
    for (const { variant, index } of calls) {
      const at = variant.id === bus.variantId ? bus.times[index - bus.first] : undefined;
      if (at === undefined || at < now) continue;
      const error = (hash(`${bus.id}/${now}`) - 0.5) * 90;
      list.push({ busId: bus.id, line: bus.line, lineVariantId: Number(bus.variantId), eta: Math.max(1, Math.round((at - now) / 1000 + error)), distance: 0 });
    }
  }
  return list.sort((a, b) => a.eta - b.eta).slice(0, 3);
}

function pointAt(points: LngLat[], meters: number): [number, number] {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const length = distanceM(a, b);
    if (meters <= length || i === points.length - 1) {
      const t = length === 0 ? 0 : Math.min(1, meters / length);
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    }
    meters -= length;
  }
  return [points[0]![0], points[0]![1]];
}

/** Número entre 0 y 1, siempre el mismo para el mismo texto. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
