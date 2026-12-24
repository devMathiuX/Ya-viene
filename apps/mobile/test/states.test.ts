import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS, type Arrival, type BusFeature } from "@ya-viene/shared";
import { resolveBoard, type Board } from "../src/lib/board.ts";
import { describeEmpty, describeGroup, describeProblem, featuresOf } from "../src/lib/format.ts";
import { stopSchedule } from "../src/lib/static-db.ts";
import { at, loadedDb, reply } from "./helpers.ts";

const NOW = at("18:00");
const schedule = stopSchedule(await loadedDb(), "103")!;
const live: Arrival = { type: "live", line: "103", variantId: "1", destination: "Aduana", arrivalAt: NOW + 240_000, vehicleId: "7", positionAt: NOW - 10_000 };
const server = (changes: Partial<Board> = {}): Board => ({ ...resolveBoard({ response: reply(NOW, [live]), receivedAt: NOW }, schedule, NOW)!, ...changes });
const phone = (now: number) => resolveBoard(undefined, schedule, now)!;

test("el lector de pantalla dice qué tiene el ómnibus", () => {
  const next: Arrival = { ...live, features: ["low_floor", "electric"] };
  assert.equal(describeGroup({ next, later: [] }, NOW), "Línea 103 a Aduana, en 4 minutos, en vivo. Eléctrico. Piso bajo");
  assert.equal(describeGroup({ next: live, later: [] }, NOW), "Línea 103 a Aduana, en 4 minutos, en vivo");
});

test("junta las características sin repetir e ignora las que no conoce", () => {
  assert.deepEqual(featuresOf([{ features: ["lift", "air"] }, {}, { features: ["air", "wifi" as BusFeature] }]), ["air", "lift"]);
});

test("con datos en vivo no hay nada que avisar", () => {
  assert.equal(describeProblem("ok", server()), undefined);
});

test("el aviso dice de dónde salen los datos que se ven", () => {
  assert.match(describeProblem("offline", phone(NOW))!, /^Sin conexión.*teórico/);
  assert.match(describeProblem("offline", server())!, /^Sin conexión.*últimos datos/);
  assert.match(describeProblem("down", phone(NOW))!, /^El servidor no responde.*teórico/);
  assert.match(describeProblem("down", server())!, /^El servidor no responde.*últimos datos/);
  assert.match(describeProblem("ok", server({ withoutLive: true }))!, /^Sin datos en vivo.*teórico/);
});

test("un día especial no promete un horario teórico que no hay", () => {
  const special = phone(NOW + 4 * DAY_MS);
  assert.equal(special.special, true);
  assert.equal(describeProblem("offline", special), "Sin conexión.");
  assert.doesNotMatch(describeProblem("ok", server({ withoutLive: true, special: true, arrivals: [] }))!, /Ves el horario/);
  assert.match(describeProblem("offline", phone(NOW + 3 * DAY_MS))!, /teórico/);
});

test("no saber no es lo mismo que no haber ómnibus", () => {
  assert.equal(describeEmpty(server(), schedule, NOW).kind, "none");
  assert.match(describeEmpty(server(), schedule, NOW, "103").detail, /línea 103/);
  assert.equal(describeEmpty(undefined, undefined, NOW).kind, "unknown");
  assert.equal(describeEmpty(phone(NOW + 30 * DAY_MS), schedule, NOW + 30 * DAY_MS).kind, "expired");
  assert.equal(describeEmpty(phone(NOW + 4 * DAY_MS), schedule, NOW + 4 * DAY_MS).kind, "special");
  assert.equal(describeEmpty(server({ special: true }), schedule, NOW).kind, "special");
});
