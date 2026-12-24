import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import type { StaticPackage, StopArrivals } from "@ya-viene/shared";
import { createApp } from "../src/app.ts";
import type { Config } from "../src/config.ts";
import { API_BASE } from "../src/imm/client.ts";
import { StaticStore } from "../src/static/store.ts";
import { local, smallPackage, vehicle, VirtualClock } from "./helpers.ts";

const T = local("2026-12-28T10:05:00");
const SECRET = "secreto-que-no-debe-salir";

async function setup(options: Partial<Config> = {}, data: StaticPackage | null = smallPackage()) {
  const dataDir = mkdtempSync(join(tmpdir(), "ya-viene-"));
  if (data) {
    writeFileSync(join(dataDir, "static.json.gz"), gzipSync(JSON.stringify(data)));
    writeFileSync(join(dataDir, "static.version.json"), '{"version":"abc"}');
  }
  const clock = new VirtualClock(T);
  const logs: string[] = [];
  const app = await createApp({
    port: 0, host: "", dataDir, credentials: { clientId: "id", clientSecret: SECRET }, apiBase: API_BASE, tokenUrl: "http://127.0.0.1:1/token",
    requestsPerMinute: 1_000, trustProxy: "", clientIpHeader: "", ...options,
  }, { clock, log: (message) => logs.push(message) });
  app.store.load();
  return { app, clock, logs };
}

test("arribos con caché de 10 s", async () => {
  const { app, clock } = await setup();
  app.fleet.update(app.store.state!.network, [vehicle(1112, T)], T);
  const get = () => app.server.inject("/v1/stops/103/arrivals");
  const first = await get();
  assert.equal(first.headers["cache-control"], "public, max-age=10");
  assert.equal(first.json<StopArrivals>().arrivals[0]!.type, "live");
  assert.equal(first.json<StopArrivals>().simulated, undefined);
  await clock.advance(9_000);
  assert.equal((await get()).body, first.body);
  await clock.advance(1_000);
  assert.equal((await get()).json<StopArrivals>().generatedAt, T + 10_000);
});

test("vehículos de una línea, y 404 para lo que no existe", async () => {
  const { app } = await setup();
  app.fleet.update(app.store.state!.network, [vehicle(1112, T)], T);
  const line = await app.server.inject("/v1/lines/158/vehicles");
  assert.equal(line.json<{ vehicles: { destination: string }[] }>().vehicles[0]!.destination, "Centro");
  for (const path of ["/v1/lines/999/vehicles", "/v1/stops/999/arrivals", "/v1/static/otra.json", "/nada"]) {
    assert.equal((await app.server.inject(path)).statusCode, 404, path);
  }
});

test("versión y descarga del paquete estático", async () => {
  const { app } = await setup();
  const version = (await app.server.inject("/v1/static/version")).json<{ path: string; bytes: number }>();
  const file = await app.server.inject(version.path);
  assert.equal(file.headers["content-encoding"], "gzip");
  assert.equal(file.rawPayload.length, version.bytes);
});

test("comprime las respuestas", async () => {
  const data = smallPackage();
  data.variants = Array.from({ length: 12 }, (_, i) => ({ ...data.variants[0]!, id: String(i), destination: `Destino ${i}` }));
  const { app } = await setup({}, data);
  const response = await app.server.inject({ url: "/v1/stops/103/arrivals", headers: { "accept-encoding": "gzip" } });
  assert.equal(response.headers["content-encoding"], "gzip");
});

test("sin horarios responde 503, no datos vacíos", async () => {
  const { app } = await setup({}, null);
  assert.equal((await app.server.inject("/v1/stops/103/arrivals")).statusCode, 503);
  assert.equal((await app.server.inject("/health")).statusCode, 503);
});

test("limita por IP, y solo cree en X-Forwarded-For si viene del proxy propio", async () => {
  const ask = async (trustProxy: string) => {
    const { app } = await setup({ requestsPerMinute: 2, trustProxy });
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await app.server.inject({ url: "/v1/static/version", headers: { "x-forwarded-for": `10.0.0.${i}` } })).statusCode);
    return codes;
  };
  assert.deepEqual(await ask(""), [200, 200, 429]);
  assert.deepEqual(await ask("127.0.0.1"), [200, 200, 200]);
});

test("limita por la IP que informa el alojamiento solo si está configurado", async () => {
  const ask = async (clientIpHeader: string) => {
    const { app } = await setup({ requestsPerMinute: 2, clientIpHeader });
    const codes: number[] = [];
    for (const ip of ["10.0.0.1", "10.0.0.2", "10.0.0.2", "10.0.0.2"]) {
      codes.push((await app.server.inject({ url: "/v1/static/version", headers: { "fly-client-ip": ip } })).statusCode);
    }
    return codes;
  };
  assert.deepEqual(await ask(""), [200, 200, 429, 429]);
  assert.deepEqual(await ask("fly-client-ip"), [200, 200, 200, 429]);
});

test("ni el secreto ni las IP llegan a los registros ni a las respuestas", async () => {
  const { app, logs } = await setup({ apiBase: "http://127.0.0.1:1" });
  await app.collector!.poll();
  const health = await app.server.inject({ url: "/health", remoteAddress: "203.0.113.7" });
  const arrivals = await app.server.inject("/v1/stops/103/arrivals");
  assert.equal(arrivals.json<StopArrivals>().simulated, true);
  assert.ok(logs.length > 0);
  const everything = logs.join("\n") + health.body + arrivals.body;
  assert.ok(!everything.includes(SECRET) && !everything.includes("203.0.113.7"));
});

test("un horario incompleto no reemplaza al bueno", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "ya-viene-"));
  const small = smallPackage();
  small.variants[0]!.trips.length = 4;
  const packages = [smallPackage(), small];
  const store = new StaticStore({
    dataDir, clock: new VirtualClock(T), log: () => {},
    build: async () => ({ version: `v${packages.length}`, warnings: [], gzip: gzipSync(JSON.stringify(packages.shift())) }),
  });
  await store.refresh();
  await assert.rejects(store.refresh(), /muchos menos viajes/);
  assert.equal(store.state!.version, "v2");
});
