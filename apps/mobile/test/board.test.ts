import assert from "node:assert/strict";
import { test } from "node:test";
import type { Arrival } from "@ya-viene/shared";
import { isExpired, resolveBoard, scheduledArrivals } from "../src/lib/board.ts";
import { stopSchedule } from "../src/lib/static-db.ts";
import { at, loadedDb, reply } from "./helpers.ts";

const NOW = at("18:00");
const live: Arrival = { type: "live", line: "103", variantId: "1", destination: "Aduana", arrivalAt: NOW + 240_000, vehicleId: "7", positionAt: NOW - 10_000 };
const schedule = stopSchedule(await loadedDb(), "103")!;

test("una respuesta reciente manda", () => {
  const board = resolveBoard({ response: reply(NOW, [live]), receivedAt: NOW }, schedule, NOW + 15_000)!;
  assert.equal(board.source, "server");
  assert.deepEqual(board.arrivals, [live]);
  assert.equal(board.withoutLive, false);
  assert.equal(board.updatedAt, NOW - 5_000);
});

test("un dato en vivo viejo nunca se muestra: a los 90 s se pasa al horario guardado", () => {
  const received = { response: reply(NOW, [live]), receivedAt: NOW };
  assert.equal(resolveBoard(received, schedule, NOW + 90_000)!.source, "server");
  const board = resolveBoard(received, schedule, NOW + 91_000)!;
  assert.equal(board.source, "phone");
  assert.ok(board.arrivals.length > 0);
  assert.ok(board.arrivals.every(({ type }) => type === "scheduled"));
  assert.equal(resolveBoard(received, undefined, NOW + 91_000), undefined);
});

test("los que ya pasaron se sacan", () => {
  const received = { response: reply(NOW, [{ ...live, arrivalAt: NOW + 5_000 }, live]), receivedAt: NOW };
  assert.deepEqual(resolveBoard(received, schedule, NOW + 60_000)!.arrivals, [live]);
});

test("corrige un teléfono con la hora mal puesta", () => {
  const wrong = NOW + 3_600_000;
  const board = resolveBoard({ response: reply(NOW, [live]), receivedAt: wrong }, schedule, wrong + 10_000)!;
  assert.equal(board.now, NOW + 10_000);
  assert.equal(board.arrivals.length, 1);
  const slowNetwork = resolveBoard({ response: reply(NOW, [live]), receivedAt: NOW + 8_000 }, schedule, NOW + 8_000)!;
  assert.equal(slowNetwork.now, NOW + 8_000);
});

test("avisa cuando el servidor no tiene posiciones", () => {
  const board = resolveBoard({ response: reply(NOW, [], { live: "off", updatedAt: null }), receivedAt: NOW }, schedule, NOW)!;
  assert.equal(board.withoutLive, true);
  assert.equal(board.updatedAt, NOW);
});

test("horario sin conexión: ordenado, hasta 3 horas y pasada la medianoche", () => {
  assert.deepEqual(scheduledArrivals(schedule, NOW).map(({ line, arrivalAt }) => [line, (arrivalAt - NOW) / 60_000]), [["103", 2], ["103", 5], ["103", 62]]);
  // El L22 de las 25:00 del lunes pasa el martes a la 1:10.
  assert.deepEqual(scheduledArrivals(schedule, at("00:30", "2026-12-29")).map(({ line, arrivalAt }) => [line, arrivalAt]), [["L22", at("01:10", "2026-12-29")]]);
});

test("víspera sin horario publicado: el de siempre, con aviso", () => {
  const board = resolveBoard(undefined, schedule, at("18:00", "2026-12-31"))!;
  assert.deepEqual(board.arrivals.map(({ type }) => type), ["scheduled", "scheduled", "scheduled"]);
  assert.equal(board.special, true);
});

test("feriado sin servicio conocido: sin horario y con aviso", () => {
  const board = resolveBoard(undefined, schedule, at("18:00", "2027-01-01"))!;
  assert.deepEqual(board.arrivals, []);
  assert.equal(board.special, true);
});

test("detecta que los horarios guardados vencieron", () => {
  assert.equal(isExpired(schedule, at("23:00", "2027-01-01")), false);
  assert.equal(isExpired(schedule, at("00:30", "2027-01-02")), true);
});
