/**
 * Arma `assets/places.json`: las calles, los números de puerta, los cruces y los lugares conocidos de Montevideo, Canelones
 * y el sur de San José.
 * Van dentro de la app para que buscar una dirección no se la cuente a nadie.
 *   npm run places --workspace @ya-viene/mobile
 * Los servidores de OpenStreetMap se saturan seguido. Si no responden, se puede bajar la consulta aparte y pasarla:
 *   node places/build.ts --lugares respuesta-de-overpass.json
 * Las direcciones de fuera de Montevideo son 55 MB en cuatro archivos. También se pueden bajar aparte y pasar su carpeta con `--ide`.
 * Si no responde el servidor de la Intendencia, `--conservar-montevideo` deja las calles de Montevideo como están y renueva el resto.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { rows as csvRows } from "../../api/src/gtfs/csv.ts";
import { placeName } from "../../api/src/static/builder.ts";
import { distanceM } from "../src/lib/geo.ts";
import { pack, unpack } from "../src/lib/pack.ts";
import { KINDS, SCALE, type Kind, type PlaceData } from "../src/lib/address.ts";

const OUTPUT = new URL("../assets/places.json", import.meta.url);
const WFS = "https://geoserver.montevideo.gub.uy/geoserver/ows?service=WFS&version=1.1.0&request=GetFeature&outputFormat=csv&srsName=EPSG:4326&typeName=geomatica:";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const AREA = { west: -56.68, south: -34.95, east: -55.36, north: -34.22 };
const BOX = [AREA.south, AREA.west, AREA.north, AREA.east].join();
/** Direcciones y calles de todo el país, un archivo por departamento. Son de la Infraestructura de Datos Espaciales (IDEuy). */
const CATALOG = "https://catalogodatos.gub.uy/api/3/action/package_show?id=";
const IDE = { doors: "ide-direcciones-geograficas-del-uruguay", streets: "ide-ejes-vias-circulacion" };
const DEPARTMENTS = ["canelones", "san_jose"];
/** Una puerta puede quedar así de lejos de la línea que une a sus vecinas guardadas. */
const TOLERANCE_M = 15;
/** Los cruces de una avenida con dos calzadas son varios puntos: a menos de esto son el mismo. */
const SAME_CROSSING_M = 80;
const SAME_PLACE_M = 400;
/** Con menos puertas no es una localidad, sino un paraje. */
const MIN_TOWN_DOORS = 60;

/** Etiquetas de OpenStreetMap de cada tipo de lugar. Vale el primero que coincide. */
const TAGS: [Kind, string, string][] = [
  ["mall", "shop", "mall"], ["terminal", "amenity", "bus_station|ferry_terminal"], ["hospital", "amenity", "hospital"], ["clinic", "amenity", "clinic"],
  ["university", "amenity", "university|college"], ["school", "amenity", "school"], ["library", "amenity", "library"],
  ["theatre", "amenity", "theatre|arts_centre"], ["cinema", "amenity", "cinema"], ["market", "amenity", "marketplace"],
  ["events", "amenity", "events_venue|conference_centre"], ["community", "amenity", "community_centre"], ["office", "amenity", "townhall|courthouse"],
  ["stadium", "leisure", "stadium"], ["sports", "leisure", "sports_centre"], ["park", "leisure", "park|garden"], ["beach", "natural", "beach"],
  ["museum", "tourism", "museum|gallery"], ["hotel", "tourism", "hotel"], ["attraction", "tourism", "attraction|zoo|theme_park|viewpoint"],
  ["supermarket", "shop", "supermarket|department_store"], ["office", "office", "government"], ["cemetery", "landuse", "cemetery"],
  ["square", "place", "square"], ["district", "place", "suburb"], ["area", "place", "neighbourhood|quarter"],
];

type Row = Record<string, string>;
type Door = [number: number, lng: number, lat: number];
interface Element { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Row }

/** Los servidores públicos cortan seguido: se prueba más de una vez. */
async function download(url: string, init?: RequestInit, attempts = 4, encoding = "utf-8"): Promise<string> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new TextDecoder(encoding).decode(await response.arrayBuffer());
  } catch (error) {
    if (attempts <= 1) throw error;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    return download(url, init, attempts - 1, encoding);
  }
}

async function layer(name: string, fields: string): Promise<Row[]> {
  const [head, ...lines] = (await download(`${WFS}${name}&propertyName=${fields},the_geom`)).trim().split(/\r?\n/);
  const columns = head!.split(",");
  return lines.map((line) => {
    // Un nombre con comas viene entre comillas.
    const cells = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain ?? "");
    return Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ""]));
  });
}

function pointOf(row: Row): [number, number] | undefined {
  const [, lng, lat] = /^POINT \((\S+) (\S+)\)$/.exec(row.the_geom ?? "") ?? [];
  return lng && lat ? [Number(lng), Number(lat)] : undefined;
}

/** Así abrevia los nombres la Intendencia de Montevideo. */
const SHORT: [RegExp, string][] = [
  [/\bAVENIDA\b/g, "AV"], [/\bBULEVAR\b/g, "BV"], [/\bCAMINO\b/g, "CNO"], [/\bRAMBLA\b/g, "RBLA"], [/\bPASAJE\b/g, "PSJE"], [/\bDOCTORA\b/g, "DRA"], [/\bDOCTOR\b/g, "DR"],
  [/\bGENERAL\b/g, "GRAL"], [/\bCORONEL\b/g, "CNEL"], [/\bCAPITAN\b/g, "CAP"], [/\bINGENIERO\b/g, "ING"], [/\bARQUITECTO\b/g, "ARQ"], [/\bPRESIDENTE\b/g, "PTE"], [/\bBRIGADIER\b/g, "BRIG"], [/^CALLE (?=\D)/, ""],
];

interface Region {
  streets: { name: string; town: string; doors: Door[] }[];
  /** Dos posiciones de `streets` y el punto donde se cruzan. */
  crossings: [a: number, b: number, lng: number, lat: number][];
  towns: PlaceData["places"];
}

async function ideRows(kind: keyof typeof IDE, folder: string | undefined): Promise<Row[]> {
  const read = async (department: string) => {
    if (folder) return readFileSync(join(folder, `${kind}-${department}.csv`), "latin1");
    const { result } = JSON.parse(await download(CATALOG + IDE[kind])) as { result: { resources: { url: string }[] } };
    const url = result.resources.find((resource) => resource.url.endsWith(`/${department}.csv`))?.url;
    if (!url) throw new Error(`El catálogo no tiene ${kind} de ${department}`);
    return download(url, undefined, 4, "latin1");
  };
  const texts = await Promise.all(DEPARTMENTS.map(read));
  return texts.flatMap((text) => {
    const [head, ...rows] = [...csvRows(text)];
    return rows.map((row) => Object.fromEntries(head!.map((column, i) => [column, row[i]?.trim() ?? ""])));
  });
}

const inArea = ([lng, lat]: readonly [number, number]) => lng > AREA.west && lng < AREA.east && lat > AREA.south && lat < AREA.north;
/** Los códigos «UYCA_SN_005» son calles sin nombre. */
const isNamed = (name: string) => name !== "" && name !== "N/A" && !/_SN_/.test(name) && !/^(SERVIDUMBRE|CAMINO VECINAL|SIN NOMBRE)/.test(name);
const townOf = (name: string) => (/RURAL$/.test(name) || name === "N/A" ? "" : placeName(name));

async function buildRegion(folder: string | undefined): Promise<Region> {
  const [doorRows, axisRows] = await Promise.all([ideRows("doors", folder), ideRows("streets", folder)]);
  const streets: Region["streets"] = [];
  const known = new Map<string, number>();
  const streetAt = (name: string, town: string): number => {
    const key = `${name}/${town}`;
    let index = known.get(key);
    if (index === undefined) {
      const short = SHORT.reduce((text, [long, abbreviated]) => text.replace(long, abbreviated), name);
      known.set(key, (index = streets.push({ name: placeName(short), town: townOf(town), doors: [] }) - 1));
    }
    return index;
  };
  const byTown = new Map<string, [number, number][]>();
  for (const row of doorRows) {
    const point: [number, number] = [Number(row.longitud), Number(row.latitud)];
    const number = Number(row.num_puerta);
    if (!inArea(point)) continue;
    const town = townOf(row.localidad!);
    if (town) byTown.set(town, [...(byTown.get(town) ?? []), point]);
    if (!isNamed(row.nombre_via!) || !(number > 0)) continue;
    const { doors } = streets[streetAt(row.nombre_via!, row.localidad!)]!;
    doors.push([number, ...point]);
  }
  for (const street of streets) {
    const seen = new Set<number>();
    street.doors = street.doors.sort((a, b) => a[0] - b[0]).filter(([number]) => !seen.has(number) && seen.add(number));
  }

  // Dos calles se cruzan donde sus ejes comparten un vértice.
  const vertices = new Map<string, { point: readonly [number, number]; streets: Set<number> }>();
  for (const { nombre, localidad, geom } of axisRows) {
    if (!isNamed(nombre!)) continue;
    const points = readLines(geom!).filter((point) => inArea(point));
    if (points.length === 0) continue;
    const street = streetAt(nombre!, localidad!);
    for (const point of points) {
      const key = `${point[0].toFixed(5)}/${point[1].toFixed(5)}`;
      const vertex = vertices.get(key) ?? { point, streets: new Set() };
      vertices.set(key, vertex);
      vertex.streets.add(street);
    }
  }
  const crossings = new Map<string, Region["crossings"]>();
  for (const { point, streets: meeting } of vertices.values()) {
    const list = [...meeting].sort((a, b) => a - b);
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      // La misma calle, a los dos lados de un límite entre localidades.
      if (streets[a]!.name === streets[b]!.name) return;
      const found = crossings.get(`${a}/${b}`) ?? [];
      if (!found.some(([, , lng, lat]) => metres([lng, lat], point) < SAME_CROSSING_M)) found.push([a, b, ...point]);
      crossings.set(`${a}/${b}`, found);
    }));
  }
  const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
  const towns = [...byTown].filter(([, points]) => points.length >= MIN_TOWN_DOORS).map(([name, points]): PlaceData["places"][number] =>
    [KINDS.indexOf("town"), name, scaled(middle(points.map(([lng]) => lng))) / SCALE, scaled(middle(points.map(([, lat]) => lat))) / SCALE]);
  return { streets, crossings: [...crossings.values()].flat(), towns };
}

/** Vértices de una línea en EWKB hexadecimal, con coordenadas UTM de la zona 21 sur. */
function readLines(hex: string): (readonly [number, number])[] {
  const data = Buffer.from(hex, "hex");
  if (data.readUInt32LE(1) !== 0x20000005 || data.readUInt32LE(5) !== 32721) throw new Error("La geometría de las calles cambió de formato");
  const points: (readonly [number, number])[] = [];
  let at = 13;
  for (let parts = data.readUInt32LE(9); parts > 0; parts--) {
    let count = data.readUInt32LE(at + 5);
    at += 9;
    for (; count > 0; count--, at += 16) points.push(fromUtm(data.readDoubleLE(at), data.readDoubleLE(at + 8)));
  }
  return points;
}

/** UTM 21 sur (EPSG:32721) a longitud y latitud, con la serie de Krüger. */
export function fromUtm(east: number, north: number): readonly [number, number] {
  const n = 1 / 298.257223563 / (2 - 1 / 298.257223563);
  const radius = (6_378_137 / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const [xi, eta] = [(north - 1e7) / (0.9996 * radius), (east - 5e5) / (0.9996 * radius)];
  const beta = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96, n ** 2 / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
  const xi1 = beta.reduce((sum, b, i) => sum - b * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta), xi);
  const eta1 = beta.reduce((sum, b, i) => sum - b * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta), eta);
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  const delta = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3, (7 * n ** 2) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
  const lat = delta.reduce((sum, d, i) => sum + d * Math.sin(2 * (i + 1) * chi), chi);
  return [-57 + (Math.atan2(Math.sinh(eta1), Math.cos(xi1)) * 180) / Math.PI, (lat * 180) / Math.PI];
}

const metres = (a: readonly [number, number], b: readonly [number, number]) => distanceM({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });

/** Deja solo las puertas que hacen falta para ubicar a las demás en proporción a su número. */
export function thin(doors: Door[], tolerance = TOLERANCE_M): Door[] {
  const keep = new Set([0, doors.length - 1]);
  const pending: [number, number][] = [[0, doors.length - 1]];
  for (let range = pending.pop(); range; range = pending.pop()) {
    const [first, last] = range;
    const [a, b] = [doors[first]!, doors[last]!];
    let worst = tolerance;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const [number, lng, lat] = doors[i]!;
      const t = (number - a[0]) / (b[0] - a[0]);
      const off = metres([lng, lat], [a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
      if (off > worst) [worst, index] = [off, i];
    }
    if (index > 0) {
      keep.add(index);
      pending.push([first, index], [index, last]);
    }
  }
  return doors.filter((_, i) => keep.has(i));
}

/** Cada grupo de `size` números, como diferencia con el anterior. */
function deltas(rows: number[][]): number[] {
  return rows.flatMap((row, i) => row.map((value, field) => value - (rows[i - 1]?.[field] ?? 0)));
}

const scaled = (value: number) => Math.round(value * SCALE);

async function downloadOsm(): Promise<string> {
  const query = `[out:json][timeout:90][bbox:${BOX}];(${TAGS.map(([, key, values]) => `nwr[name][${key}~"^(${values})$"];`).join("")});out center tags;`;
  for (const server of OVERPASS) {
    const text = await download(server, { method: "POST", headers: { "user-agent": "generic-client" }, body: new URLSearchParams({ data: query }) }, 3).catch(() => undefined);
    if (text) return text;
  }
  throw new Error("Ningún servidor de OpenStreetMap respondió");
}

function knownPlaces(osm: string): PlaceData["places"] {
  const { elements } = JSON.parse(osm) as { elements: Element[] };
  const found: PlaceData["places"] = [];
  for (const { tags, center, lat = center?.lat, lon = center?.lon } of elements) {
    const kind = TAGS.find(([, key, values]) => new RegExp(`^(${values})$`).test(tags[key] ?? ""))?.[0];
    const name = tags.name?.trim();
    if (!kind || !name || lat === undefined || lon === undefined) continue;
    const index = KINDS.indexOf(kind);
    if (found.some(([, other, x, y]) => other === name && metres([x, y], [lon, lat]) < SAME_PLACE_M)) continue;
    found.push([index, name, Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]);
  }
  return found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
}

const packDoors = (known: Door[]) => (known.length ? pack(deltas(thin(known).map(([number, lng, lat]) => [number, scaled(lng), scaled(lat)]))) : "");

interface City {
  streets: string[];
  doors: string[];
  crossings: number[][];
}

async function downloadCity(): Promise<City> {
  const [doorRows, crossingRows] = await Promise.all([
    layer("v_sig_accesos_montevideo", "cod_nombre_via,nom_calle,num_puerta"),
    layer("v_sig_cruces_montevideo", "cod_nombre_via_ini,nom_calle_ini,cod_nombre_via_fin,nom_calle_fin"),
  ]);
  const names = new Map<string, string>();
  const doors = new Map<string, Map<number, Door>>();
  for (const row of doorRows) {
    const point = pointOf(row);
    const number = Number(row.num_puerta);
    const code = row.cod_nombre_via!;
    if (!point || !row.nom_calle || !(number > 0)) continue;
    names.set(code, row.nom_calle);
    let street = doors.get(code);
    if (!street) doors.set(code, (street = new Map()));
    if (!street.has(number)) street.set(number, [number, ...point]);
  }
  const crossings = new Map<string, [number, number][]>();
  for (const row of crossingRows) {
    const point = pointOf(row);
    const [a, b] = [row.cod_nombre_via_ini!, row.cod_nombre_via_fin!];
    if (!point || a === b || !row.nom_calle_ini || !row.nom_calle_fin) continue;
    names.set(a, row.nom_calle_ini);
    names.set(b, row.nom_calle_fin);
    const key = Number(a) < Number(b) ? `${a}/${b}` : `${b}/${a}`;
    const known = crossings.get(key) ?? [];
    if (!known.some((other) => metres(other, point) < SAME_CROSSING_M)) known.push(point);
    crossings.set(key, known);
  }
  const codes = [...names.keys()].sort((a, b) => Number(a) - Number(b));
  const index = new Map(codes.map((code, i) => [code, i]));
  const pairs = [...crossings].flatMap(([key, points]) => {
    const [a, b] = key.split("/").map((code) => index.get(code)!);
    return points.map(([lng, lat]) => [a!, b!, scaled(lng), scaled(lat)]);
  });
  return {
    streets: codes.map((code) => placeName(names.get(code)!)),
    doors: codes.map((code) => packDoors([...(doors.get(code)?.values() ?? [])].sort((a, b) => a[0] - b[0]))),
    crossings: pairs,
  };
}

/** Las calles de Montevideo que ya están en la app: son las que no llevan localidad. */
function savedCity(): City {
  const data = JSON.parse(readFileSync(OUTPUT, "utf8")) as PlaceData;
  const streets = data.streets.split("\n");
  const count = streets.findIndex((name) => name.includes("\t"));
  const own = count < 0 ? streets.length : count;
  const flat = unpack(data.crossings);
  for (let i = 4; i < flat.length; i++) flat[i] = flat[i]! + flat[i - 4]!;
  const crossings = Array.from({ length: flat.length / 4 }, (_, i) => flat.slice(i * 4, i * 4 + 4));
  return { streets: streets.slice(0, own), doors: data.doors.split("\n").slice(0, own), crossings: crossings.filter(([a]) => a! < own) };
}

export async function buildPlaces({ osmFile, ideFolder, keepCity = false }: { osmFile?: string; ideFolder?: string; keepCity?: boolean }): Promise<PlaceData> {
  const [city, osm, region] = await Promise.all([keepCity ? savedCity() : downloadCity(), osmFile ? readFileSync(osmFile, "utf8") : downloadOsm(), buildRegion(ideFolder)]);
  const first = city.streets.length;
  const crossings = [...city.crossings, ...region.crossings.map(([a, b, lng, lat]) => [a + first, b + first, scaled(lng), scaled(lat)])].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
  return {
    // Primero las de Montevideo. De las demás se guarda la localidad, porque los nombres se repiten de una a otra.
    streets: [...city.streets, ...region.streets.map(({ name, town }) => `${name}\t${town}`)].join("\n"),
    doors: [...city.doors, ...region.streets.map((street) => packDoors(street.doors))].join("\n"),
    crossings: pack(deltas(crossings)),
    places: [...knownPlaces(osm), ...region.towns],
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { lugares: { type: "string" }, ide: { type: "string" }, "conservar-montevideo": { type: "boolean" } } });
  const data = await buildPlaces({ osmFile: values.lugares, ideFolder: values.ide, keepCity: values["conservar-montevideo"] });
  const count = data.streets.split("\n").length;
  // Una descarga incompleta no puede reemplazar datos buenos.
  if (count < 10_000 || data.doors.length < 800_000 || data.places.length < 2_000) throw new Error("La descarga vino incompleta");
  const text = JSON.stringify(data);
  writeFileSync(OUTPUT, `${text}\n`);
  console.log(`places.json: ${count} calles, ${data.places.length} lugares, ${Math.round(text.length / 1024)} KB`);
}
