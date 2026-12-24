import { createHmac, randomBytes } from "node:crypto";
import compress from "@fastify/compress";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { Config } from "./config.ts";
import { API_BASE, ImmClient } from "./imm/client.ts";
import { systemClock, type Clock } from "./imm/limiter.ts";
import { Collector } from "./live/collector.ts";
import { Fleet } from "./live/fleet.ts";
import { notFound, Routes, type Reply } from "./routes.ts";
import { StaticStore } from "./static/store.ts";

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
  const fleet = new Fleet();
  const store = new StaticStore({
    dataDir: config.dataDir, clock, log, client,
    onChange: () => {
      fleet.clear();
      routes.clearCache();
    },
  });
  const collector = client && new Collector({ client, fleet, clock, log, network: () => store.state?.network });
  const arrivalMs: number[] = [];
  const routes = new Routes({ state: () => store.state, fleet, collector, clock, simulated, latencies: arrivalMs });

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
  server.setNotFoundHandler((_request, reply) => send(reply, notFound()));

  let next = 0;
  server.addHook("onResponse", (request, reply, done) => {
    if (request.routeOptions.url === "/v1/stops/:id/arrivals") arrivalMs[next++ % LATENCIES_KEPT] = reply.elapsedTime;
    done();
  });

  const send = (reply: FastifyReply, { status, headers, body }: Reply) =>
    reply.code(status).headers(headers).send(typeof body === "string" ? body : Buffer.from(body.buffer, body.byteOffset, body.length));
  server.get<{ Params: { id: string } }>("/v1/stops/:id/arrivals", (request, reply) => send(reply, routes.arrivals(request.params.id)));
  server.get<{ Params: { line: string } }>("/v1/lines/:line/vehicles", (request, reply) => send(reply, routes.vehicles(request.params.line)));
  server.get("/v1/static/version", (_request, reply) => send(reply, routes.staticVersion()));
  server.get<{ Params: { file: string } }>("/v1/static/:file", { compress: false }, (request, reply) => send(reply, routes.staticFile(request.params.file)));
  server.get("/health", (_request, reply) => send(reply, routes.health()));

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
