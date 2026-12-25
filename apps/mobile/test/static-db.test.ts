import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduledPasses } from "@ya-viene/shared";
import { allLines, allStops, calendarOf, directionsOf, findStop, importPackage, isCurrent, linesAt, stopSchedule, stopsOf } from "../src/lib/static-db.ts";
import { resolveBoard } from "../src/lib/board.ts";
import { loadedDb, memoryDb, PACKAGE, at } from "./helpers.ts";

test("guarda el paquete y lo devuelve igual", async () => {
  const db = await loadedDb();
  assert.deepEqual(allStops(db), PACKAGE.stops);
  assert.deepEqual(allLines(db), ["103", "L22"]);
  assert.equal(findStop(db, "1030")?.name, "Av Lezica y Niña");
  assert.equal(findStop(db, "9"), undefined);
  assert.deepEqual(linesAt(db, "103"), ["103", "L22"]);
});

test("los destinos salen del más frecuente al menos, con las paradas en orden de recorrido", async () => {
  const db = await loadedDb();
  assert.deepEqual(directionsOf(db, "103").map(({ destination }) => destination), ["Aduana", "Plaza España"]);
  assert.deepEqual(stopsOf(db, "1").map(({ id }) => id), ["3991", "103", "1030"]);
  assert.deepEqual(stopsOf(db, "3").map(({ id }) => id), ["1030", "103"]);
});

test("el recorte de una parada da los mismos horarios que el paquete completo", async () => {
  const db = await loadedDb();
  const schedule = stopSchedule(db, "103")!;
  assert.equal(schedule.calls.length, 3);
  for (const { variant, index } of schedule.calls) {
    const full = PACKAGE.variants.find(({ id }) => id === variant.id)!;
    const range = [at("00:00"), at("23:59", "2026-12-29")] as const;
    const expected = scheduledPasses(PACKAGE, full, index, ...range);
    assert.ok(expected.length > 0);
    assert.deepEqual(scheduledPasses(schedule.data, variant, index, ...range), expected);
  }
  assert.equal(stopSchedule(db, "9"), undefined);
});

test("rechaza un formato que no conoce", async () => {
  await assert.rejects(importPackage(memoryDb(), JSON.stringify({ ...PACKAGE, format: 3 })), /Formato/);
});

test("una base guardada con otro formato no se usa", async () => {
  const db = await loadedDb();
  assert.equal(isCurrent(db), true);
  await db.execAsync("UPDATE meta SET format = 1");
  assert.equal(isCurrent(db), false);
  const old = memoryDb();
  await old.execAsync("CREATE TABLE meta (days TEXT)");
  assert.equal(isCurrent(old), false);
  assert.equal(isCurrent(memoryDb()), false);
});

test("guarda qué días es aproximado el horario suburbano, y avisa solo si se ve uno", async () => {
  const suburban = { id: "m5035", line: "4D", destination: "Las Piedras", stops: [1, 2], shape: "", trips: [1000, 18 * 3600, 0, 1] };
  const db = await loadedDb({ ...PACKAGE, variants: [...PACKAGE.variants, suburban], days: { "20261228": [0, 1000] }, approximate: { "20261228": [1000] } });
  assert.deepEqual(calendarOf(db).approximate, { "20261228": [1000] });
  const board = (stop: string) => resolveBoard(undefined, stopSchedule(db, stop), at("17:30"))!;
  assert.deepEqual([board("103").suburbanApproximate, board("3991").suburbanApproximate], [true, false]);
});
