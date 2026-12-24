import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { thin } from "../places/build.ts";
import { buildAddressIndex, searchPlaces, type PlaceData } from "../src/lib/address.ts";
import { distanceM } from "../src/lib/geo.ts";
import { pack, unpack } from "../src/lib/pack.ts";
import { parsePlace, planHref } from "../src/lib/place.ts";

const index = buildAddressIndex(JSON.parse(readFileSync(new URL("../assets/places.json", import.meta.url), "utf8")) as PlaceData);
const STOPS = [{ id: "3991", name: "Av Gral San Martin y Vilardebo", lng: -56.1857, lat: -34.8766 }];
const find = (text: string) => searchPlaces(index, STOPS, text);
const first = (text: string) => {
  const [item] = find(text);
  return item?.kind === "place" ? item.place : undefined;
};
const near = (text: string, lng: number, lat: number, meters = 40) => {
  const place = first(text);
  assert.ok(place && distanceM(place, { lng, lat }) < meters, `${text}: ${JSON.stringify(place)}`);
};

test("empaquetar números y volver a leerlos da lo mismo", () => {
  const values = [0, 1, -1, 15, 16, -561865, 348999, 1_000_000];
  assert.deepEqual(unpack(pack(values)), values);
});

test("ubica un número de puerta donde lo tiene la Intendencia", () => {
  near("18 de julio 1360", -56.186167, -34.905699);
  near("Bulevar Artigas 1825", -56.165215, -34.894324);
  near("avenida rivera 3200", -56.146069, -34.902924);
  near("Luis Alberto de Herrera 1290, Montevideo", -56.137256, -34.904094);
  near("José Ellauri 350 apto 4", -56.158328, -34.923332);
});

test("encuentra un cruce, escrito de cualquier forma", () => {
  for (const text of ["Rivera y Soca", "soca esquina rivera", "rivera casi soca"]) near(text, -56.1561, -34.9031);
  assert.equal(first("soca y rivera")!.name, "Av Dr Francisco Soca y Av Gral Rivera");
});

test("una calle sola pide el número o la esquina", () => {
  const [street] = find("18 de julio");
  assert.equal(street?.kind, "street");
  assert.match(street.more, /número o la esquina/);
  const [missing] = find("canelones 9999");
  assert.ok(missing?.kind === "street" && /No encontramos el 9999/.test(missing.more));
});

test("encuentra lugares conocidos, paradas y nombres populares", () => {
  assert.match(first("tres cruces")!.name, /Tres Cruces/);
  assert.equal(first("montevideo shopping")!.name, "Montevideo Shopping");
  assert.equal(first("3991")!.detail, "Parada 3991");
  assert.match(first("propios 2500")!.name, /Batlle y Ordoñez 2500/);
  assert.deepEqual(find("xyzzy"), []);
  assert.deepEqual(find("  "), []);
});

test("sacar puertas intermedias no mueve a las demás más de lo permitido", () => {
  const doors = Array.from({ length: 50 }, (_, i): [number, number, number] => [100 + i * 10, -56.2 + i * 0.0001, i < 25 ? -34.9 : -34.9 + (i - 25) * 0.0001]);
  const kept = thin(doors, 15);
  assert.ok(kept.length < 6);
  assert.deepEqual([kept[0], kept.at(-1)], [doors[0], doors.at(-1)]);
});

test("un lugar viaja entero de una pantalla a otra, y uno dañado se descarta", () => {
  const place = { name: "Casa", detail: "Pocitos", lng: -56.15, lat: -34.91 };
  const { params } = planHref({ ...place, id: "1" } as typeof place) as unknown as { params: { to: string } };
  assert.deepEqual(parsePlace(params.to), place);
  for (const text of [undefined, "", "{", "null", '{"name":"x"}', '{"name":"x","lng":"1","lat":2}']) assert.equal(parsePlace(text), undefined);
});
