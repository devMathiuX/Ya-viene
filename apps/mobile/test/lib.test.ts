import assert from "node:assert/strict";
import { test } from "node:test";
import { groupArrivals } from "../src/lib/board.ts";
import { isFavorite, parseFavorites, toggleFavorite } from "../src/lib/favorites.ts";
import { describeGroup, formatDistance, formatWait, splitDestination } from "../src/lib/format.ts";
import { distanceM, nearestStops } from "../src/lib/geo.ts";
import { buildIndex, search } from "../src/lib/search.ts";
import { compareLines } from "../src/lib/static-db.ts";
import { at, PACKAGE } from "./helpers.ts";

const index = buildIndex(PACKAGE.stops, ["17", "103", "L22", "D10"]);
const ids = (text: string) => search(index, text).stops.map(({ id }) => id);

test("busca por línea o número de parada", () => {
  assert.deepEqual(search(index, "103").lines, ["103"]);
  assert.deepEqual(ids("103"), ["103", "1030"]);
  assert.deepEqual(search(index, "l22").lines, ["L22"]);
  assert.deepEqual(search(index, "L 22").lines, ["L22"]);
});

test("busca cruces sin importar tildes, orden, conectores ni abreviaturas", () => {
  for (const text of ["8 de octubre y garibaldi", "Garibaldi esq. 8 de Octubre", "avenida 8 de octubre gari", "  OCTUBRE  garib "]) assert.deepEqual(ids(text), ["103"], text);
  assert.deepEqual(ids("nina"), ["1030"]);
  assert.deepEqual(ids("general san martín"), ["3991"]);
  assert.deepEqual(ids("garibaldi y lezica"), []);
  assert.deepEqual(search(index, " y "), { lines: [], stops: [] });
});

test("minutos hacia abajo, y hora del reloj desde los 60", () => {
  const now = at("18:00");
  assert.equal(formatWait(now + 59_000, now).value, "Ya");
  assert.equal(formatWait(now - 5_000, now).value, "Ya");
  assert.deepEqual(formatWait(now + 119_000, now), { value: "1", unit: "min", spoken: "en 1 minuto" });
  assert.equal(formatWait(now + 59.9 * 60_000, now).value, "59");
  assert.equal(formatWait(now + 7 * 3_600_000, now).value, "01:00");
});

test("paradas cercanas por distancia, sin las que quedan lejos", () => {
  const here = { lng: -56.15, lat: -34.879 };
  assert.ok(Math.abs(distanceM(here, PACKAGE.stops[1]!) - 111) < 1);
  assert.deepEqual(nearestStops(PACKAGE.stops, here, 5).map(({ stop }) => stop.id), ["103"]);
  assert.equal(formatDistance(4), "10 m");
  assert.equal(formatDistance(1234), "1,2 km");
});

test("favoritos: parada entera o líneas sueltas", () => {
  let list = toggleFavorite([], "1", "A", "103");
  list = toggleFavorite(list, "2", "B");
  list = toggleFavorite(list, "1", "A", "17");
  assert.deepEqual(list, [{ stopId: "1", stopName: "A", lines: ["103", "17"] }, { stopId: "2", stopName: "B" }]);
  assert.equal(isFavorite(list, "1"), false);
  assert.equal(isFavorite(list, "1", "17"), true);
  assert.deepEqual(toggleFavorite(list, "1", "A")[0], { stopId: "1", stopName: "A" });
  assert.deepEqual(toggleFavorite(toggleFavorite(list, "1", "A", "17"), "1", "A", "103").map(({ stopId }) => stopId), ["2"]);
  assert.deepEqual(toggleFavorite(list, "2", "B").map(({ stopId }) => stopId), ["1"]);
  assert.deepEqual(parseFavorites(JSON.stringify(list)), list);
  for (const broken of [null, "", "{", "{}", '[{"stopId":1}]']) assert.deepEqual(parseFavorites(broken), []);
});

test("orden de líneas", () => {
  assert.deepEqual(["L22", "103", "17", "D10", "L4"].sort(compareLines), ["17", "103", "D10", "L4", "L22"]);
});

test("una fila por línea y destino, con los que siguen al lado", () => {
  const now = at("18:00");
  const arrival = (line: string, destination: string, minutes: number, type: "live" | "scheduled" = "live") => ({ type, line, variantId: "1", destination, arrivalAt: now + minutes * 60_000 });
  const groups = groupArrivals([arrival("60", "Portones", 5), arrival("60", "Aduana", 6), arrival("60", "Portones", 18, "scheduled"), arrival("17", "Portones", 20)]);
  assert.deepEqual(groups.map(({ next, later }) => [next.line, next.destination, later.length]), [["60", "Portones", 1], ["60", "Aduana", 0], ["17", "Portones", 0]]);
  assert.equal(describeGroup(groups[0]!, now), "Línea 60 a Portones, en 5 minutos, en vivo. Después, en 18 minutos, horario teórico");
});

test("separa el destino de por dónde va", () => {
  assert.deepEqual(splitDestination("Portones (Por Utu Cerro)"), { place: "Portones", via: "Por Utu Cerro" });
  assert.deepEqual(splitDestination("Barrio Obrero (Racine)"), { place: "Barrio Obrero (Racine)", via: undefined });
});
