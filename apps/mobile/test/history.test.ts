import assert from "node:assert/strict";
import { test } from "node:test";
import { addStopVisit, addTrip, mostViewed, parseStopVisits, parseTrips, splitTrips, type StopVisit, type Trip } from "../src/lib/history.ts";
import { parsePlaces, putPlace, savedAt, type SavedPlace } from "../src/lib/places.ts";

const HOUR = 3_600_000;
const work = { name: "18 de Julio 1360", lng: -56.1865, lat: -34.9058 };
const park = { name: "Parque Rodó", lng: -56.1668, lat: -34.9135 };
const home: SavedPlace = { id: "casa", label: "Casa", icon: "home", name: "Rivera 2500", lng: -56.16, lat: -34.9 };

test("viajes: cuenta los repetidos y separa los frecuentes de los últimos", () => {
  let trips: Trip[] = [];
  trips = addTrip(trips, work, undefined, 0);
  trips = addTrip(trips, park, undefined, 1 * HOUR);
  trips = addTrip(trips, { ...work, lat: work.lat + 0.0001 }, undefined, 2 * HOUR);
  trips = addTrip(trips, work, home, 3 * HOUR);
  assert.equal(trips.length, 3, "salir de otro lado es otro viaje");
  const { frequent, recent } = splitTrips(trips, 3);
  assert.deepEqual(frequent.map(({ to, count }) => [to.name, count]), [[work.name, 2]]);
  assert.deepEqual(recent.map(({ to, from }) => [to.name, from?.name]), [[work.name, "Rivera 2500"], ["Parque Rodó", undefined]]);
  assert.deepEqual(parseTrips(JSON.stringify(trips)), trips);
});

test("abrir lo mismo enseguida cuenta una sola vez", () => {
  const trips = addTrip(addTrip([], work, undefined, 0), work, undefined, 60_000);
  assert.deepEqual(trips.map(({ count, lastAt }) => [count, lastAt]), [[1, 60_000]]);
});

test("paradas: las más vistas, sin las favoritas, y con un tope de memoria", () => {
  let visits: StopVisit[] = [];
  for (const [i, id] of ["1", "2", "3", "2", "1", "1"].entries()) visits = addStopVisit(visits, id, `Parada ${id}`, i * HOUR);
  assert.deepEqual(mostViewed(visits, [], 2).map(({ stopId }) => stopId), ["1", "2"]);
  assert.deepEqual(mostViewed(visits, ["1"], 2).map(({ stopId }) => stopId), ["2", "3"]);
  for (let i = 0; i < 100; i++) visits = addStopVisit(visits, `x${i}`, "X", (10 + i) * HOUR);
  assert.equal(visits.length, 40);
});

test("lugares: agrega, reemplaza y encuentra", () => {
  const gym: SavedPlace = { ...park, id: "9", label: "Gimnasio", icon: "gym" };
  const list = putPlace(putPlace([], home), gym);
  assert.deepEqual(putPlace(list, { ...home, icon: "heart" }).map(({ icon }) => icon), ["heart", "gym"]);
  assert.equal(savedAt(list, park)?.label, "Gimnasio");
  assert.equal(savedAt(list, work), undefined);
  assert.deepEqual(parsePlaces(JSON.stringify(list)), list);
  assert.equal(parsePlaces(JSON.stringify([{ ...home, icon: "nave" }]))[0]?.icon, "pin");
});

test("lo guardado que esté dañado se descarta", () => {
  for (const broken of [null, "", "{", "{}", "[null, 3]", '[{"id":1}]', '[{"to":{"name":"A"},"count":1,"lastAt":1}]']) {
    assert.deepEqual([parsePlaces(broken), parseTrips(broken), parseStopVisits(broken)], [[], [], []], String(broken));
  }
});
