import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { LineVehicles } from "@ya-viene/shared";
import { buildPage, OUTPUT } from "../map/build.ts";
import { directionThrough, isInCity } from "../src/lib/map-view.ts";
import { shapeOf } from "../src/lib/static-db.ts";
import { describeAge, resolveVehicles } from "../src/lib/vehicles.ts";
import { at, loadedDb, PACKAGE } from "./helpers.ts";

const NOW = at("18:00");
const response = (extra: Partial<LineVehicles> = {}): LineVehicles => ({
  line: "103", generatedAt: NOW, updatedAt: NOW, live: "ok",
  vehicles: [
    { id: "a", variantId: "1", destination: "Aduana", position: [-56.18, -34.87], at: NOW - 20_000 },
    { id: "b", variantId: "4", destination: "Plaza España", position: [-56.2, -34.8], at: NOW - 20_000 },
    { id: "c", variantId: "2", destination: "Aduana", position: [-56.15, -34.88], at: NOW - 80_000 },
  ],
  ...extra,
});
const ids = (received: LineVehicles, phoneNow: number, receivedAt = NOW) =>
  resolveVehicles({ response: received, receivedAt }, "Aduana", phoneNow)!.buses.map(({ id }) => id);

test("el mapa muestra los ómnibus del destino elegido, aunque sean de otra variante", () => {
  assert.deepEqual(ids(response(), NOW), ["a", "c"]);
});

test("una posición de más de 90 s sale del mapa", () => {
  assert.deepEqual(ids(response(), NOW + 15_000), ["a"]);
});

test("sin respuesta reciente, o con posiciones viejas en el servidor, no hay nada en vivo", () => {
  assert.equal(resolveVehicles({ response: response(), receivedAt: NOW }, "Aduana", NOW + 91_000)!.status, "none");
  for (const live of ["stale", "off"] as const) {
    const result = resolveVehicles({ response: response({ live }), receivedAt: NOW }, "Aduana", NOW)!;
    assert.equal(result.status, "none");
    assert.deepEqual(result.buses, []);
  }
});

test("con la hora del teléfono mal puesta, la antigüedad se cuenta con la del servidor", () => {
  const phone = NOW + 7_200_000;
  assert.deepEqual(ids(response(), phone, phone), ["a", "c"]);
  assert.equal(resolveVehicles({ response: response(), receivedAt: phone }, "Aduana", phone + 5_000)!.now, NOW + 5_000);
});

test("describe la antigüedad de una posición", () => {
  assert.equal(describeAge(NOW - 1_000, NOW), "Posición de recién");
  assert.equal(describeAge(NOW - 21_000, NOW), "Posición de hace 20 s");
});

test("desde una parada, la línea se muestra en un sentido que pasa por ahí", async () => {
  const db = await loadedDb({ ...PACKAGE, variants: PACKAGE.variants.map((variant) => (variant.id === "4" ? { ...variant, stops: [0] } : variant)) });
  assert.equal(directionThrough(db, "103", "1030")?.destination, "Aduana");
  assert.equal(directionThrough(db, "L22", "3991"), undefined);
});

test("lee el trazo guardado de un recorrido", async () => {
  const db = await loadedDb({ ...PACKAGE, variants: PACKAGE.variants.map((variant) => ({ ...variant, shape: `trazo-${variant.id}` })) });
  assert.equal(shapeOf(db, "3"), "trazo-3");
  assert.equal(shapeOf(db, "9"), "");
});

test("reconoce si la persona está dentro del mapa", () => {
  assert.equal(isInCity({ lng: -56.18, lat: -34.9 }), true);
  assert.equal(isInCity({ lng: -54.95, lat: -34.96 }), false);
});

test("map.html está al día con la carpeta map", async () => {
  const saved = readFileSync(OUTPUT, "utf8");
  assert.ok(saved === (await buildPage()), "Corré: npm run map --workspace @ya-viene/mobile");
  assert.match(saved, /default-src 'none'/);
});
