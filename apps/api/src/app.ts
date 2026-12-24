import { createHmac, randomBytes } from "node:crypto";
import compress from "@fastify/compress";
import rateLimit from "@fastify/rate-limit";
import type { LineVehicles, StaticVersion, StopArrivals } from "@ya-viene/shared";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { Config } from "./config.ts";
import { API_BASE, ImmClient } from "./imm/client.ts";
import { systemClock, type Clock } from "./imm/limiter.ts";
import { lineVehicles, liveStatus, stopArrivals } from "./live/board.ts";
import { Collector } from "./live/collector.ts";
import { Fleet } from "./live/fleet.ts";
import { StaticStore } from "./static/store.ts";
import { percentile } from "./stats.ts";

const CACHE_MS = 10_000;
const LATENCIES_KEPT = 5_000;

export interface App {
  server: FastifyInstance;
  store: StaticStore;
  fleet: Fleet;
  collector: Collector | undefined;
  start(): void;
  stop(): Promise<void>;
}

export async function createApp(config: Config, options: { clock?: Clock; log?: (message: string) => void } = {}): Promise<App> {
  const clock = options.clock ?? systemClock;
  const log = options.log ?? ((message: string) => console.log(`${new Date().toISOString()} ${message}`));
  const simulated = config.apiBase !== API_BASE;
  const client = config.credentials && new ImmClient({
    credentials: config.credentials, baseUrl: config.apiBase, tokenUrl: config.tokenUrl, maxAttempts: 1, clock,
  });
  const cache = new Map<string, { until: number; body: string }>();
  const fleet = new Fleet();
  const store = new StaticStore({
    dataDir: config.dataDir, clock, log, client,
    onChange: () => {
      fleet.clear();
      cache.clear();
    },
  });
  const collector = client && new Collector({ client, fleet, clock, log, network: () => store.state?.network });

  // Sin registro de pedidos: Fastify anotaría la IP de cada uno.
  const server = Fastify({ logger: false, trustProxy: config.trustProxy || false });
  await server.register(compress, { encodings: ["br", "gzip"], threshold: 1024 });
  // El limitador guarda un resumen con clave aleatoria, en memoria, no la IP.
  const salt = randomBytes(16);
  await server.register(rateLimit, {
    max: config.requestsPerMinute,
    timeWindow: 60_000,
    keyGenerator: (request) => {
      const header = config.clientIpHeader && request.headers[config.clientIpHeader];
      return createHmac("sha256", salt).update(typeof header === "string" && header ? header : request.ip).digest("base64");
    },
    errorResponseBuilder: () => Object.assign(new Error("Demasiados pedidos. Probá en un minuto."), { statusCode: 429 }),
  });
  server.setErrorHandler((error: { statusCode?: number; message: string }, _request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) log(`Error al responder: ${error.message}`);
    return reply.code(status).send({ error: status === 500 ? "Error interno" : error.message });
  });
  server.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "No existe" }));

  const arrivalMs: number[] = [];
  let next = 0;
  server.addHook("onResponse", (request, reply, done) => {
    if (request.routeOptions.url === "/v1/stops/:id/arrivals") arrivalMs[next++ % LATENCIES_KEPT] = reply.elapsedTime;
    done();
  });

  /** Responde desde la caché de 10 s; solo guarda claves que existen, así que no crece sin límite. */
  const cached = (reply: FastifyReply, key: string, compute: (now: number) => StopArrivals | LineVehicles | undefined) => {
    if (!store.state) return reply.code(503).header("retry-after", "10").send({ error: "Cargando horarios" });
    const now = clock.now();
    let entry = cache.get(key);
    if (!entry || entry.until <= now) {
      const value = compute(now);
      if (!value) return reply.code(404).send({ error: "No existe" });
      entry = { until: now + CACHE_MS, body: JSON.stringify(simulated ? { ...value, simulated: true } : value) };
      cache.set(key, entry);
    }
    return reply.type("application/json; charset=utf-8")
      .header("cache-control", `public, max-age=${Math.ceil((entry.until - now) / 1000)}`).send(entry.body);
  };

  server.get<{ Params: { id: string } }>("/v1/stops/:id/arrivals", (request, reply) => {
    const { id } = request.params;
    return cached(reply, `stop/${id}`, (now) => stopArrivals(store.state!.network, fleet, id, now));
  });

  server.get<{ Params: { line: string } }>("/v1/lines/:line/vehicles", (request, reply) => {
    const { line } = request.params;
    return cached(reply, `line/${line}`, (now) => lineVehicles(store.state!.network, fleet, line, now));
  });

  server.get("/v1/static/version", (_request, reply) => {
    const { state } = store;
    if (!state) return reply.code(503).header("retry-after", "10").send({ error: "Cargando horarios" });
    const body: StaticVersion = {
      version: state.version, path: `/v1/static/${state.version}.json`, bytes: state.gzip.length, generatedAt: state.network.data.generatedAt,
    };
    return reply.header("cache-control", "public, max-age=300").send(body);
  });

  server.get<{ Params: { file: string } }>("/v1/static/:file", { compress: false }, (request, reply) => {
    const { state } = store;
    if (!state || request.params.file !== `${state.version}.json`) return reply.code(404).send({ error: "No existe" });
    return reply.type("application/json; charset=utf-8").header("content-encoding", "gzip")
      .header("cache-control", "public, max-age=31536000, immutable").send(state.gzip);
  });

  server.get("/health", (_request, reply) => {
    const now = clock.now();
    const live = liveStatus(fleet, now);
    const { state } = store;
    const buses = fleet.active(now);
    const differences = collector?.samples ?? [];
    const seconds = (value: number | undefined) => (value === undefined ? null : Math.round(value));
    return reply.code(state ? 200 : 503).header("cache-control", "no-store").send({
      status: !state ? "starting" : collector && live !== "ok" ? "degraded" : "ok",
      simulated,
      live,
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
      arrivalsLatencyMs: { samples: arrivalMs.length, p95: percentile(arrivalMs, 95) ?? null },
    });
  });

  return {
    server, store, fleet, collector,
    start() {
      if (simulated) log("ATENCIÓN: datos en vivo del simulador, no de la Intendencia");
      if (!client) log("Sin credenciales: solo horarios teóricos");
      store.start();
      collector?.start();
    },
    async stop() {
      collector?.stop();
      store.stop();
      await server.close();
    },
  };
}
