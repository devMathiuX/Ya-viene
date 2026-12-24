import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import type { StopArrivals } from "@ya-viene/shared";
import { Backend, type DurableState, type Env } from "../src/cloudflare/backend.ts";
import { local, smallPackage, vehicle, VirtualClock } from "./helpers.ts";

const T = local("2026-12-28T10:05:00");
const HORARIOS_URL = "https://horarios.invalid/horarios.json.gz";
const MINUTE = 60_000;

function setup(options: { credentials?: boolean; schedule?: () => Response; buses?: () => Response; pauses?: string } = {}) {
  const clock = new VirtualClock(T);
  const kept = new Map<string, unknown>();
  let alarm: number | null = null;
  const state: DurableState = { storage: {
    kv: { get: (key) => kept.get(key), put: (key, value) => void kept.set(key, value) },
    getAlarm: async () => alarm,
    setAlarm: async (at) => { alarm = at; },
  } };
  const env: Env = { HORARIOS_URL, ...(options.pauses ? { PAUSAS: options.pauses } : {}), ...(options.credentials === false ? {} : { IMM_CLIENT_ID: "id", IMM_CLIENT_SECRET: "secreto" }) };
  /** Llamadas a la Intendencia, no a los horarios. */
  const calls: number[] = [];
  const schedule = options.schedule ?? (() => new Response(gzipSync(JSON.stringify(smallPackage()))));
  const fetcher = (async (input: string | URL) => {
    const url = String(input);
    if (url === HORARIOS_URL) return schedule();
    calls.push(clock.now());
    if (url.includes("mvdapi-auth")) return Response.json({ access_token: "t", expires_in: 300 });
    if (url.includes("upcomingbuses")) return Response.json([]);
    return options.buses?.() ?? Response.json([vehicle(1112, clock.now())]);
  }) as typeof fetch;
  const create = () => new Backend(state, env, { clock, fetch: fetcher });
  let backend = create();
  return {
    clock, calls, kept,
    alarmAt: () => alarm,
    restart: () => { backend = create(); },
    get: (path: string, ip = "203.0.113.7") => backend.fetch(new Request(`https://ya-viene.invalid${path}`, { headers: { "cf-connecting-ip": ip } })),
    /** Hace sonar las alarmas como Cloudflare, hasta que pase `ms`. */
    async run(ms: number) {
      const end = clock.now() + ms;
      while (alarm !== null && alarm <= end) {
        await clock.advance(Math.max(0, alarm - clock.now()));
        let done = false;
        const round = backend.alarm().finally(() => { done = true; });
        while (!done) await clock.advance(100);
        await round;
      }
      if (clock.now() < end) await clock.advance(end - clock.now());
    },
  };
}

const peak = (calls: number[]) => Math.max(...calls.map((from) => calls.filter((at) => at >= from && at < from + MINUTE).length));

test("el primer pedido pone en marcha las consultas, y después responde en vivo", async () => {
  const { get, run, alarmAt } = setup();
  assert.equal(alarmAt(), null);
  assert.equal((await get("/v1/stops/103/arrivals")).status, 503);
  await run(1_000);
  const body = (await (await get("/v1/stops/103/arrivals")).json()) as StopArrivals;
  assert.equal(body.arrivals[0]!.type, "live");
  assert.equal((await get("/v1/stops/999/arrivals")).status, 404);
  assert.equal((await get("/v1/stops/%E0/arrivals")).status, 404);
});

test("nunca más de 10 llamadas por minuto, aunque Cloudflare reinicie el objeto en cada ronda", async () => {
  const { get, run, restart, calls } = setup();
  await get("/health");
  await run(20 * MINUTE);
  assert.ok(calls.length > 80, `${calls.length} llamadas`);
  assert.ok(peak(calls) <= 10);
  const before = calls.length;
  for (let i = 0; i < 40; i++) {
    restart();
    await run(15_000);
  }
  assert.ok(calls.length > before + 40);
  assert.ok(peak(calls) <= 10, `${peak(calls)} en un minuto`);
});

test("con la API caída espacia las consultas y la alarma no se pierde", async () => {
  const { get, run, calls, alarmAt, clock } = setup({ buses: () => new Response("", { status: 503 }) });
  await get("/health");
  await run(30 * MINUTE);
  assert.ok(calls.length < 30, `${calls.length} llamadas`);
  assert.ok(alarmAt()! > clock.now());
});

test("no consulta a la Intendencia durante una pausa, y después retoma", async () => {
  const { get, run, calls } = setup({ pauses: "2026-12-28T10:15-03:00/2026-12-28T10:45-03:00" });
  await get("/health");
  const paused = async () => ((await (await get("/health")).json()) as { paused: boolean }).paused;
  assert.equal(await paused(), false);
  await run(20 * MINUTE);
  assert.equal(await paused(), true);
  await run(40 * MINUTE);
  const [from, to] = [local("2026-12-28T10:15:00"), local("2026-12-28T10:45:00")];
  assert.ok(calls.some((at) => at < from));
  assert.deepEqual(calls.filter((at) => at >= from + 1_000 && at < to), []);
  assert.ok(calls.some((at) => at >= to && at < to + MINUTE));
  assert.throws(() => setup({ pauses: "mañana" }), /PAUSAS/);
});

test("guarda los horarios y los conserva si la descarga falla o viene incompleta", async () => {
  let response = () => new Response(gzipSync(JSON.stringify(smallPackage())));
  const { get, run, restart } = setup({ schedule: () => response() });
  await get("/health");
  await run(1_000);
  const version = await (await get("/v1/static/version")).text();
  const { path, bytes } = JSON.parse(version) as { path: string; bytes: number };
  const file = await get(path);
  assert.equal(file.headers.get("content-encoding"), "gzip");
  assert.equal((await file.arrayBuffer()).byteLength, bytes);

  restart();
  assert.equal(await (await get("/v1/static/version")).text(), version);
  const small = smallPackage();
  small.variants[0]!.trips.length = 4;
  for (const bad of [() => new Response("", { status: 404 }), () => new Response("roto"), () => new Response(gzipSync(JSON.stringify(small)))]) {
    response = bad;
    await run(4 * 60 * MINUTE);
    assert.equal(await (await get("/v1/static/version")).text(), version);
  }
});

test("limita por IP sin guardar la IP", async () => {
  const { get, run, kept } = setup({ credentials: false });
  await get("/health");
  await run(1_000);
  let last = 0;
  for (let i = 0; i < 301; i++) last = (await get("/v1/static/version")).status;
  assert.equal(last, 429);
  assert.equal((await get("/v1/static/version", "203.0.113.8")).status, 200);
  await run(MINUTE);
  assert.equal((await get("/v1/static/version")).status, 200);
  assert.ok(!JSON.stringify([...kept]).includes("203.0.113.7"));
});
