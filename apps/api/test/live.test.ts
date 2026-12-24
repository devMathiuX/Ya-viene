import assert from "node:assert/strict";
import { test } from "node:test";
import { ImmClient } from "../src/imm/client.ts";
import { busFeatures } from "../src/imm/types.ts";
import { lineVehicles, stopArrivals } from "../src/live/board.ts";
import { backoffMs, Collector } from "../src/live/collector.ts";
import { Fleet } from "../src/live/fleet.ts";
import { Network } from "../src/static/network.ts";
import { local, smallPackage, vehicle, VirtualClock } from "./helpers.ts";

const network = new Network(smallPackage());
const T = local("2026-12-28T10:05:00");
const seconds = (at: number, now: number) => Math.round((at - now) / 1000);

function board(fleet: Fleet, stop: string, now: number, net = network) {
  return stopArrivals(net, fleet, stop, now)!.arrivals.map((a) => [a.type, seconds(a.arrivalAt, now)]);
}

test("el ómnibus en vivo reemplaza a su viaje teórico y no a los demás", () => {
  const fleet = new Fleet();
  fleet.update(network, [vehicle(1112, T)], T);
  // Le faltan 2 paradas de 200 s; el siguiente es el de las 10:30.
  assert.deepEqual(board(fleet, "103", T), [["live", 400], ["scheduled", 2100]]);
});

test("un ómnibus que ya pasó no vuelve a aparecer como teórico", () => {
  const fleet = new Fleet();
  const now = local("2026-12-28T10:02:00");
  // Adelantado: su horario por la parada 101 es 10:03.
  fleet.update(network, [vehicle(1500, now)], now);
  assert.deepEqual(board(fleet, "101", now), [["scheduled", 1880]]);
  // Aunque deje de transmitir.
  assert.deepEqual(board(fleet, "101", now + 75_000), [["scheduled", 1805]]);
});

test("sin cambios de posición por más de 90 s deja de ser en vivo, aunque la API renueve la hora", () => {
  const fleet = new Fleet();
  for (let s = 0; s <= 105; s += 15) fleet.update(network, [vehicle(1112, T + s * 1000)], T + s * 1000);
  assert.deepEqual(board(fleet, "103", T + 90_000)[0], ["live", 310]);
  assert.deepEqual(board(fleet, "103", T + 105_000)[0], ["scheduled", 195]);
});

test("un ómnibus sin viaje conocido ocupa el lugar del teórico más cercano", () => {
  const fleet = new Fleet();
  fleet.update(network, [vehicle(1112, T, "03:00")], T);
  assert.deepEqual(board(fleet, "103", T), [["live", 400], ["scheduled", 2100]]);
});

test("antes de salir cuenta desde la hora de salida", () => {
  const fleet = new Fleet();
  const now = local("2026-12-28T09:55:00");
  fleet.update(network, [vehicle(0, now)], now);
  assert.deepEqual(board(fleet, "101", now)[0], ["live", 500]);
});

test("no estima fuera del recorrido y usa el teórico", () => {
  const fleet = new Fleet();
  const lost = vehicle(1112, T);
  lost.location.coordinates = [-56.1, -34.87];
  fleet.update(network, [lost], T);
  assert.deepEqual(board(fleet, "103", T).map(([type]) => type), ["scheduled", "scheduled"]);
});

test("estado de los datos en vivo, última parada y parada inexistente", () => {
  const fleet = new Fleet();
  assert.equal(stopArrivals(network, fleet, "103", T)!.live, "off");
  fleet.update(network, [], T);
  assert.equal(stopArrivals(network, fleet, "103", T)!.live, "ok");
  assert.equal(stopArrivals(network, fleet, "103", T + 91_000)!.live, "stale");
  assert.deepEqual(board(fleet, "104", T), []);
  assert.equal(stopArrivals(network, fleet, "999", T), undefined);
});

test("muestra solo las características que la API afirma", () => {
  const bus = vehicle(1112, T);
  const features = (access: string, thermalConfort: string, emissions: string) => busFeatures({ ...bus, access, thermalConfort, emissions });
  assert.deepEqual(features("PISO BAJO", "Aire Acondicionado", "Cero emisiones"), ["electric", "air", "low_floor"]);
  assert.deepEqual(features("PLATAFORMA ELEVADORA", "Sin datos", "Bajas emisiones"), ["lift"]);
  assert.deepEqual(features("COMÚN", "Sin datos", "Euro III"), []);
  assert.deepEqual(features("Sin datos", "Sin datos", "Sin datos"), []);
  assert.deepEqual(busFeatures(bus), []);
});

test("las características van con el ómnibus en vivo y no con el horario teórico", () => {
  const fleet = new Fleet();
  fleet.update(network, [{ ...vehicle(1112, T), access: "PISO BAJO", thermalConfort: "Aire Acondicionado" }], T);
  assert.deepEqual(stopArrivals(network, fleet, "103", T)!.arrivals.map(({ type, features }) => [type, features]), [["live", ["air", "low_floor"]], ["scheduled", undefined]]);
  assert.deepEqual(lineVehicles(network, fleet, "158", T)!.vehicles[0]!.features, ["air", "low_floor"]);
  const plain = new Fleet();
  plain.update(network, [vehicle(1112, T)], T);
  assert.equal("features" in stopArrivals(network, plain, "103", T)!.arrivals[0]!, false);
});

test("avisa cuando rige un horario especial, y muestra los teóricos igual", () => {
  const special = new Network(smallPackage({ "20261228": [0] }, { "20261228": [14_400, 108_000] }));
  const result = stopArrivals(special, new Fleet(), "101", T)!;
  assert.equal(result.notice, "special_schedule");
  assert.deepEqual(result.arrivals.map(({ type }) => type), ["scheduled"]);
});

/** API falsa sobre el reloj virtual. Cuenta cada llamada, token incluido. */
function fakeApi(clock: VirtualClock, status: () => number = () => 200) {
  const calls: { at: number; path: string }[] = [];
  const fetcher = (async (input: URL) => {
    calls.push({ at: clock.now(), path: input.pathname });
    if (input.pathname === "/token") return Response.json({ access_token: "t", expires_in: 300 });
    if (status() !== 200) return new Response(null, { status: status() });
    if (input.pathname.endsWith("upcomingbuses")) return Response.json([{ busId: "50:1", line: "158", lineVariantId: 1, eta: 300, distance: 900 }]);
    // Da vueltas al recorrido para tener siempre un ómnibus en camino.
    return Response.json([vehicle(((clock.now() - T) / 1000 * 5) % 3000, clock.now())]);
  }) as unknown as typeof fetch;
  const client = new ImmClient({ credentials: { clientId: "a", clientSecret: "b" }, clock, fetch: fetcher, maxAttempts: 1, baseUrl: "http://sim", tokenUrl: "http://sim/token" });
  const fleet = new Fleet();
  const collector = new Collector({ client, fleet, clock, network: () => network, log: () => {}, random: () => 0.5 });
  return { calls, collector, fleet };
}

test("una hora de recolección nunca pasa de 10 llamadas por minuto", async () => {
  const clock = new VirtualClock(T);
  const { calls, collector } = fakeApi(clock);
  collector.start();
  await clock.advance(3_600_000);
  collector.stop();
  const peak = Math.max(...calls.map((a) => calls.filter((b) => b.at > a.at - 60_000 && b.at <= a.at).length));
  assert.ok(peak <= 10, `máximo ${peak}`);
  assert.ok(calls.filter((c) => c.path === "/buses").length >= 235);
  assert.ok(collector.samples.length > 20);
});

test("ante 429 espera cada vez más y se recupera", async () => {
  const clock = new VirtualClock(T);
  let status = 429;
  const { calls, collector, fleet } = fakeApi(clock, () => status);
  collector.start();
  await clock.advance(20 * 60_000);
  // 15 s fijos serían 80 consultas.
  assert.ok(calls.length < 15, `${calls.length} llamadas`);
  assert.equal(fleet.updatedAt, null);
  assert.ok(collector.failures > 3);
  status = 200;
  await clock.advance(5 * 60_000);
  collector.stop();
  assert.equal(collector.failures, 0);
  assert.notEqual(fleet.updatedAt, null);
});

test("la espera crece, varía, tiene tope y respeta Retry-After", () => {
  assert.equal(backoffMs(1, 0, () => 1), 30_000);
  assert.equal(backoffMs(1, 0, () => 0), 15_000);
  assert.equal(backoffMs(3, 0, () => 1), 120_000);
  assert.equal(backoffMs(20, 0, () => 1), 300_000);
  assert.equal(backoffMs(1, 60_000, () => 0), 60_000);
});
