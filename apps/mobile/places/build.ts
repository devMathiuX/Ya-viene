/**
 * Arma `assets/places.json`: las calles, los números de puerta, los cruces y los lugares conocidos de Montevideo.
 * Van dentro de la app para que buscar una dirección no se la cuente a nadie.
 *   npm run places --workspace @ya-viene/mobile
 * Los servidores de OpenStreetMap se saturan seguido. Si no responden, se puede bajar la consulta aparte y pasarla:
 *   node places/build.ts --lugares respuesta-de-overpass.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { placeName } from "../../api/src/static/builder.ts";
import { distanceM } from "../src/lib/geo.ts";
import { pack } from "../src/lib/pack.ts";
import { KINDS, SCALE, type Kind, type PlaceData } from "../src/lib/address.ts";

const OUTPUT = new URL("../assets/places.json", import.meta.url);
const WFS = "https://geoserver.montevideo.gub.uy/geoserver/ows?service=WFS&version=1.1.0&request=GetFeature&outputFormat=csv&srsName=EPSG:4326&typeName=geomatica:";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const BOX = "-34.95,-56.47,-34.69,-55.98";
/** Una puerta puede quedar así de lejos de la línea que une a sus vecinas guardadas. */
const TOLERANCE_M = 15;
/** Los cruces de una avenida con dos calzadas son varios puntos: a menos de esto son el mismo. */
const SAME_CROSSING_M = 80;
const SAME_PLACE_M = 400;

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
async function download(url: string, init?: RequestInit, attempts = 4): Promise<string> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    if (attempts <= 1) throw error;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    return download(url, init, attempts - 1);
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

export async function buildPlaces(osmFile?: string): Promise<PlaceData> {
  const [doorRows, crossingRows, osm] = await Promise.all([
    layer("v_sig_accesos_montevideo", "cod_nombre_via,nom_calle,num_puerta"),
    layer("v_sig_cruces_montevideo", "cod_nombre_via_ini,nom_calle_ini,cod_nombre_via_fin,nom_calle_fin"),
    osmFile ? readFileSync(osmFile, "utf8") : downloadOsm(),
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
  }).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
  return {
    streets: codes.map((code) => placeName(names.get(code)!)).join("\n"),
    doors: codes.map((code) => {
      const known = [...(doors.get(code)?.values() ?? [])].sort((a, b) => a[0] - b[0]);
      return known.length ? pack(deltas(thin(known).map(([number, lng, lat]) => [number, scaled(lng), scaled(lat)]))) : "";
    }).join("\n"),
    crossings: pack(deltas(pairs)),
    places: knownPlaces(osm),
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { lugares: { type: "string" } } });
  const data = await buildPlaces(values.lugares);
  const count = data.streets.split("\n").length;
  // Una descarga incompleta no puede reemplazar datos buenos.
  if (count < 4_500 || data.doors.length < 500_000 || data.places.length < 1_500) throw new Error("La descarga vino incompleta");
  const text = JSON.stringify(data);
  writeFileSync(OUTPUT, `${text}\n`);
  console.log(`places.json: ${count} calles, ${data.places.length} lugares, ${Math.round(text.length / 1024)} KB`);
}
