import { isSuburban } from "@ya-viene/shared";
import { distanceM } from "./geo.ts";
import { unpack } from "./pack.ts";
import type { Place } from "./place.ts";
import { words } from "./search.ts";
import type { Stop } from "./static-db.ts";

/** Tipos de lugares conocidos. El orden es el del archivo: los nuevos van al final. */
export const KINDS = [
  "mall", "terminal", "hospital", "clinic", "university", "school", "library", "theatre", "cinema", "market", "events", "community", "office",
  "stadium", "sports", "park", "beach", "museum", "hotel", "attraction", "supermarket", "cemetery", "square", "district", "area", "town",
] as const;
export type Kind = (typeof KINDS)[number];

/** Cómo se nombra cada tipo y cuánto se busca, de 0 a 1. */
const KIND_INFO: Record<Kind, [name: string, weight: number]> = {
  mall: ["Shopping", 0.95], terminal: ["Terminal", 0.95], hospital: ["Hospital", 0.9], clinic: ["Centro de salud", 0.4], university: ["Universidad", 0.7],
  school: ["Centro educativo", 0.2], library: ["Biblioteca", 0.4], theatre: ["Teatro", 0.6], cinema: ["Cine", 0.6], market: ["Mercado o feria", 0.5],
  events: ["Sala de eventos", 0.5], community: ["Centro social", 0.2], office: ["Oficina pública", 0.5], stadium: ["Estadio", 0.8], sports: ["Club deportivo", 0.4],
  park: ["Parque", 0.6], beach: ["Playa", 0.8], museum: ["Museo", 0.6], hotel: ["Hotel", 0.4], attraction: ["Atracción", 0.5],
  supermarket: ["Supermercado", 0.3], cemetery: ["Cementerio", 0.5], square: ["Plaza", 0.6], district: ["Barrio", 0.9], area: ["Zona", 0.3], town: ["Localidad", 0.95],
};

/** Las coordenadas se guardan como enteros, con una precisión de unos 5 metros. */
export const SCALE = 1e4;

/** Contenido de `assets/places.json`. */
export interface PlaceData {
  /** Nombres, uno por renglón. Fuera de Montevideo, después de un tabulador va la localidad, o nada si es rural. */
  streets: string;
  /** Por calle: número, longitud y latitud de cada puerta guardada, como diferencia con la anterior. */
  doors: string;
  /** Dos calles y el punto donde se cruzan, como diferencia con el cruce anterior. */
  crossings: string;
  places: [kind: number, name: string, lng: number, lat: number][];
}

export interface AddressIndex {
  streets: { name: string; words: string[]; doors: string; town: string | undefined; townWords: string[] }[];
  /** Grupos de 4: calle, calle, longitud, latitud. */
  crossings: Int32Array;
  places: { place: Place; words: string[]; weight: number }[];
  districts: Place[];
}

/** `more`: falta el número o la esquina. Al elegirla se completa lo escrito, en vez de elegir un punto cualquiera de la calle. */
export type Suggestion = { kind: "place"; icon: "pin" | "cross" | "bus"; place: Place } | { kind: "street"; name: string; more: string };

const MAX_RESULTS = 20;
const MAX_CROSSINGS = 12;
/** Un número más allá del último de la calle todavía se ubica en la punta. */
const BEYOND = 60;
const MAX_DISTRICT_M = 2_500;
/** Con esto la gente nombra algunas calles, aunque el nombre oficial sea otro. */
const NICKNAMES: Record<string, string> = { "bv jose batlle ordonez": "propios", "av dr luis alberto de herrera": "larranaga", "av gral san martin": "", "bv gral artigas": "" };
/** Lo que se escribe y no ayuda a encontrar. */
const NOISE = new Set(["calle", "numero", "nro", "casi", "entre", "con"]);
const CITY = new Set(["montevideo", "uruguay"]);
const EXTRA = new Set(["apto", "apartamento", "ap", "piso", "bis", "unidad"]);

export function buildAddressIndex(data: PlaceData): AddressIndex {
  const doors = data.doors.split("\n");
  const flat = unpack(data.crossings);
  const crossings = new Int32Array(flat.length);
  for (let i = 0; i < flat.length; i++) crossings[i] = flat[i]! + (i >= 4 ? crossings[i - 4]! : 0);
  const known = data.places.map(([kind, name, lng, lat]) => ({ kind: KINDS[kind] ?? "attraction", name, lng, lat }));
  const districts = known.filter(({ kind }) => kind === "district" || kind === "town").map(({ name, lng, lat }): Place => ({ name, lng, lat }));
  return {
    streets: data.streets.split("\n").map((line, i) => {
      const [name = "", town] = line.split("\t");
      const own = words(name);
      const nickname = NICKNAMES[own.join(" ")];
      return { name, words: nickname ? [...own, nickname] : own, doors: doors[i] ?? "", town: town || undefined, townWords: town ? words(town) : [] };
    }),
    crossings, districts,
    places: known.map(({ kind, name, lng, lat }) => {
      const [label, weight] = KIND_INFO[kind];
      return { place: { name, detail: label, lng, lat }, words: words(`${name} ${label}`), weight };
    }),
  };
}

export function searchPlaces(index: AddressIndex, stops: readonly Stop[], text: string): Suggestion[] {
  let wanted = words(text);
  const extra = wanted.findIndex((word, i) => i > 0 && EXTRA.has(word));
  if (extra > 0) wanted = wanted.slice(0, extra);
  const isStreet = wanted[0] === "calle";
  // «Colonia 1234, Montevideo», pero no «Montevideo Shopping».
  while (wanted.length > 2 && CITY.has(wanted.at(-1)!)) wanted = wanted.slice(0, -1);
  const useful = wanted.filter((word) => !NOISE.has(word));
  if (useful.length > 0) wanted = useful;
  // Cada palabra es un bit: más de 30 no entran, y nadie escribe tantas.
  wanted = wanted.slice(0, 12);
  if (wanted.length === 0) return [];
  const all = (1 << wanted.length) - 1;

  const found: { score: number; item: Suggestion }[] = [];
  const add = (score: number, item: Suggestion) => found.push({ score, item });
  // El número va al final, o antes de la localidad: «Artigas 500, Las Piedras».
  const numberAt = wanted.findLastIndex((word, i) => i > 0 && /^\d{1,5}$/.test(word));
  const number = numberAt > 0 ? Number(wanted[numberAt]) : undefined;
  const beforeNumber = (1 << Math.max(0, numberAt)) - 1;
  const afterNumber = numberAt > 0 ? all & ~beforeNumber & ~(1 << numberAt) : 0;

  const masks = new Int32Array(index.streets.length);
  index.streets.forEach((street, i) => {
    let mask = matches(street.words, wanted);
    // «Artigas 500, Las Piedras». La localidad sola no nombra ninguna calle.
    const town = matches(street.townWords, wanted);
    if ((mask & ~town) !== 0) mask |= town;
    masks[i] = mask;
    if (mask === 0) return;
    // Las calles más largas son las más buscadas.
    const rank = rankOf([...street.words, ...street.townWords], wanted) - Math.min(0.9, street.doors.length / 1_500) - (isStreet ? 2 : 0.5);
    if (number !== undefined && (mask & beforeNumber) === beforeNumber && (matches(street.townWords, wanted) & afterNumber) === afterNumber) {
      const point = locateDoor(street.doors, number);
      if (point) add(rank - 5, { kind: "place", icon: "pin", place: { name: `${street.name} ${number}`, ...detailOf(index, street.town, point), ...point } });
    }
    if (mask === all) {
      const middle = middleOf(street.doors);
      add(rank, { kind: "street", name: street.name, more: middle || street.town ? `${street.town ?? (middle && districtAt(index, middle)) ?? "Calle"} · agregá el número o la esquina` : "Agregá la esquina" });
    }
  });

  if (wanted.length > 1) {
    const { crossings } = index;
    let count = 0;
    const pairs: { score: number; at: number }[] = [];
    for (let i = 0; i < crossings.length; i += 4) {
      const [a, b] = [masks[crossings[i]!]!, masks[crossings[i + 1]!]!];
      if (a === 0 || b === 0 || (a | b) !== all || a === all || b === all) continue;
      const [one, two] = [index.streets[crossings[i]!]!, index.streets[crossings[i + 1]!]!];
      const importance = Math.min(0.9, (one.doors.length + two.doors.length) / 3_000);
      pairs.push({ at: i, score: rankOf([...one.words, ...two.words, ...one.townWords], wanted) - importance - 1 });
    }
    pairs.sort((a, b) => a.score - b.score);
    for (const { at, score } of pairs) {
      if (count++ === MAX_CROSSINGS) break;
      let [one, two] = [crossings[at]!, crossings[at + 1]!];
      // Primero la calle que se escribió primero.
      if (!(masks[one]! & 1) && masks[two]! & 1) [one, two] = [two, one];
      const point = { lng: crossings[at + 2]! / SCALE, lat: crossings[at + 3]! / SCALE };
      add(score, { kind: "place", icon: "cross", place: { name: `${index.streets[one]!.name} y ${index.streets[two]!.name}`, ...detailOf(index, index.streets[one]!.town, point), ...point } });
    }
  }

  for (const { place, words: known, weight } of index.places) {
    if (matches(known, wanted) !== all) continue;
    const district = place.detail === KIND_INFO.district[0] || place.detail === KIND_INFO.town[0] ? undefined : districtAt(index, place);
    add(rankOf(known, wanted) - weight - 0.3, { kind: "place", icon: "pin", place: { ...place, detail: district ? `${place.detail} · ${district}` : place.detail } });
  }

  const code = wanted.join("");
  for (const { id, name, lng, lat } of stops) if (id === code && !isSuburban(id)) add(-9, { kind: "place", icon: "bus", place: { name, detail: `Parada ${id}`, lng, lat } });

  // La calle está, pero el número no.
  if (found.length === 0 && number !== undefined && numberAt === wanted.length - 1) {
    return searchPlaces(index, stops, wanted.slice(0, -1).join(" ")).filter((item) => item.kind === "street")
      .map((item) => ({ ...item, more: `No encontramos el ${number}. Probá con otro número o con la esquina` }));
  }

  const seen = new Set<string>();
  return found.sort((a, b) => a.score - b.score).map(({ item }) => item).filter((item) => {
    const key = item.kind === "street" ? `${item.name}/${item.more}` : `${item.place.name}/${item.place.detail}`;
    return !seen.has(key) && seen.add(key);
  }).slice(0, MAX_RESULTS);
}

/** Un bit por cada palabra buscada que está, entera o a medio escribir. */
function matches(known: string[], wanted: string[]): number {
  let mask = 0;
  for (let i = 0; i < wanted.length; i++) if (known.some((word) => word.startsWith(wanted[i]!))) mask |= 1 << i;
  return mask;
}

/** Menos es mejor: palabras a medio escribir y palabras de más. */
function rankOf(known: string[], wanted: string[]): number {
  const partial = wanted.filter((word) => !known.includes(word)).length;
  return (partial > 0 ? 1 : 0) + Math.min(6, known.length) * 0.05;
}

function readDoors(text: string): number[] {
  const values = unpack(text);
  for (let i = 3; i < values.length; i++) values[i] = values[i]! + values[i - 3]!;
  return values;
}

/** Dónde queda un número de puerta, en proporción a los más cercanos que se conocen. */
export function locateDoor(text: string, number: number): { lng: number; lat: number } | undefined {
  const doors = readDoors(text);
  const count = doors.length / 3;
  if (count === 0) return undefined;
  const at = (i: number) => ({ number: doors[i * 3]!, lng: doors[i * 3 + 1]! / SCALE, lat: doors[i * 3 + 2]! / SCALE });
  let next = 0;
  while (next < count && doors[next * 3]! < number) next++;
  if (next === count || next === 0) {
    const end = at(next === 0 ? 0 : count - 1);
    return Math.abs(end.number - number) <= BEYOND ? { lng: end.lng, lat: end.lat } : undefined;
  }
  const [a, b] = [at(next - 1), at(next)];
  const t = (number - a.number) / (b.number - a.number);
  return { lng: a.lng + t * (b.lng - a.lng), lat: a.lat + t * (b.lat - a.lat) };
}

function middleOf(text: string): { lng: number; lat: number } | undefined {
  const doors = readDoors(text);
  const i = Math.floor(doors.length / 6) * 3;
  return doors.length ? { lng: doors[i + 1]! / SCALE, lat: doors[i + 2]! / SCALE } : undefined;
}

export function districtAt(index: AddressIndex, point: { lng: number; lat: number }): string | undefined {
  let best: string | undefined;
  let least = MAX_DISTRICT_M;
  for (const district of index.districts) {
    const meters = distanceM(point, district);
    if (meters < least) [least, best] = [meters, district.name];
  }
  return best;
}

function detailOf(index: AddressIndex, town: string | undefined, point: { lng: number; lat: number }): { detail?: string } {
  const detail = town ?? districtAt(index, point);
  return detail ? { detail } : {};
}
