import { TRIP_FIELDS, type StaticPackage, type StaticVariant } from "@ya-viene/shared";
import type { PlannerData } from "./planner.ts";

/** Versión del paquete que esta app entiende. */
const FORMAT = 2;

/** Lo que se usa de SQLite. Lo cumplen `expo-sqlite` en el teléfono y `node:sqlite` en las pruebas. */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: (string | number)[]): Promise<unknown>;
  getAllSync<T>(sql: string, params: (string | number)[]): T[];
  getAllAsync<T>(sql: string, params: (string | number)[]): Promise<T[]>;
}

export interface Stop {
  id: string;
  name: string;
  lng: number;
  lat: number;
}

/** Una línea que para en una parada, con la posición de esa parada en el recorrido. */
export interface StopCall {
  variant: StaticVariant;
  index: number;
}

/** El recorte del paquete que hace falta para calcular los horarios de una parada. */
export interface StopSchedule {
  data: StaticPackage;
  calls: StopCall[];
}

export interface Direction {
  variantId: string;
  destination: string;
}

/**
 * Guarda el paquete descargado en una base vacía. SQLite lee el JSON por su cuenta:
 * así no se traba la pantalla interpretando 3 MB en JavaScript.
 */
export async function importPackage(db: Db, json: string): Promise<void> {
  await db.execAsync(`
    CREATE TABLE raw (json TEXT NOT NULL);
    CREATE TABLE meta (format INTEGER NOT NULL, days TEXT NOT NULL, special TEXT NOT NULL, generatedAt INTEGER NOT NULL, approximate TEXT NOT NULL);
    CREATE TABLE stops (idx INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, lng REAL NOT NULL, lat REAL NOT NULL);
    CREATE TABLE variants (idx INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, line TEXT NOT NULL, destination TEXT NOT NULL, shape TEXT NOT NULL, trips TEXT NOT NULL);
    CREATE TABLE calls (stop INTEGER NOT NULL, variant INTEGER NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (stop, variant, position)) WITHOUT ROWID;
    CREATE TABLE profiles (idx INTEGER PRIMARY KEY, seconds TEXT NOT NULL);
  `);
  await db.runAsync("INSERT INTO raw VALUES (?)", [json]);
  const [head] = db.getAllSync<{ format: number }>("SELECT json_extract(json, '$.format') AS format FROM raw", []);
  if (head?.format !== FORMAT) throw new Error("Formato de horarios desconocido");
  await db.execAsync(`
    BEGIN;
    INSERT INTO meta SELECT json_extract(json, '$.format'), json_extract(json, '$.days'), json_extract(json, '$.special'), json_extract(json, '$.generatedAt'), COALESCE(json_extract(json, '$.approximate'), '{}') FROM raw;
    INSERT INTO stops SELECT key, json_extract(value, '$.id'), json_extract(value, '$.name'), json_extract(value, '$.lng'), json_extract(value, '$.lat')
      FROM raw, json_each(raw.json, '$.stops');
    INSERT INTO variants SELECT key, json_extract(value, '$.id'), json_extract(value, '$.line'), json_extract(value, '$.destination'), json_extract(value, '$.shape'), json_extract(value, '$.trips')
      FROM raw, json_each(raw.json, '$.variants');
    INSERT INTO calls SELECT s.value, v.key, s.key
      FROM raw, json_each(raw.json, '$.variants') AS v, json_each(v.value, '$.stops') AS s;
    INSERT INTO profiles SELECT key, value FROM raw, json_each(raw.json, '$.profiles');
    DROP TABLE raw;
    CREATE INDEX variants_line ON variants (line);
    CREATE INDEX calls_variant ON calls (variant, position);
    COMMIT;
  `);
}

/** Una base guardada por otra versión de la app puede tener otro formato, o ni siquiera la columna. */
export function isCurrent(db: Db): boolean {
  try {
    return db.getAllSync<{ format: number }>("SELECT format, approximate FROM meta", [])[0]?.format === FORMAT;
  } catch {
    return false;
  }
}

export function allStops(db: Db): Stop[] {
  return db.getAllSync<Stop>("SELECT id, name, lng, lat FROM stops ORDER BY idx", []);
}

export function allLines(db: Db): string[] {
  return db.getAllSync<{ line: string }>("SELECT DISTINCT line FROM variants", []).map(({ line }) => line).sort(compareLines);
}

export function findStop(db: Db, id: string): Stop | undefined {
  return db.getAllSync<Stop>("SELECT id, name, lng, lat FROM stops WHERE id = ?", [id])[0];
}

export function linesAt(db: Db, stopId: string): string[] {
  return db.getAllSync<{ line: string }>(
    "SELECT DISTINCT v.line FROM stops s JOIN calls c ON c.stop = s.idx JOIN variants v ON v.idx = c.variant WHERE s.id = ?", [stopId],
  ).map(({ line }) => line).sort(compareLines);
}

/** Destinos de una línea, del más frecuente al menos. Cada uno lleva el recorrido con más viajes. */
export function directionsOf(db: Db, line: string): Direction[] {
  const variants = db.getAllSync<Direction & { trips: number }>(
    "SELECT id AS variantId, destination, json_array_length(trips) AS trips FROM variants WHERE line = ? ORDER BY trips DESC, id", [line],
  );
  const found = new Map<string, Direction & { total: number }>();
  for (const { variantId, destination, trips } of variants) {
    const known = found.get(destination);
    if (known) known.total += trips;
    else found.set(destination, { variantId, destination, total: trips });
  }
  return [...found.values()].sort((a, b) => b.total - a.total).map(({ variantId, destination }) => ({ variantId, destination }));
}

export function stopsOf(db: Db, variantId: string): Stop[] {
  return db.getAllSync<Stop>(
    `SELECT s.id, s.name, s.lng, s.lat FROM variants v JOIN calls c ON c.variant = v.idx JOIN stops s ON s.idx = c.stop
     WHERE v.id = ? ORDER BY c.position`, [variantId],
  );
}

/** El trazo del recorrido, codificado. */
export function shapeOf(db: Db, variantId: string): string {
  return db.getAllSync<{ shape: string }>("SELECT shape FROM variants WHERE id = ?", [variantId])[0]?.shape ?? "";
}

export function stopSchedule(db: Db, stopId: string): StopSchedule | undefined {
  const [meta] = db.getAllSync<{ days: string; special: string; approximate: string; generatedAt: number }>("SELECT * FROM meta", []);
  if (!meta || !findStop(db, stopId)) return undefined;
  const calls = db.getAllSync<{ id: string; line: string; destination: string; trips: string; position: number }>(
    `SELECT v.id, v.line, v.destination, v.trips, c.position FROM stops s
     JOIN calls c ON c.stop = s.idx JOIN variants v ON v.idx = c.variant WHERE s.id = ?`, [stopId],
  ).map(({ position, trips, ...variant }): StopCall => ({
    index: position, variant: { ...variant, trips: JSON.parse(trips) as number[], stops: [], shape: "" },
  }));
  const wanted = new Set<number>();
  for (const { variant } of calls) for (let i = 3; i < variant.trips.length; i += TRIP_FIELDS) wanted.add(variant.trips[i]!);
  const profiles: number[][] = [];
  for (const { idx, seconds } of db.getAllSync<{ idx: number; seconds: string }>(
    "SELECT idx, seconds FROM profiles WHERE idx IN (SELECT value FROM json_each(?))", [JSON.stringify([...wanted])],
  )) profiles[idx] = JSON.parse(seconds) as number[];
  return {
    calls,
    data: {
      format: FORMAT, source: "open-data", generatedAt: meta.generatedAt, stops: [], variants: [], profiles,
      days: JSON.parse(meta.days) as StaticPackage["days"], special: JSON.parse(meta.special) as StaticPackage["special"],
      approximate: JSON.parse(meta.approximate) as Record<string, number[]>,
    },
  };
}

/** Toda la red, para calcular trayectos. Cada columna sale de SQLite como un solo texto: pasar 60.000 filas de a una es lento. */
export async function plannerData(db: Db): Promise<PlannerData> {
  const lists = await db.getAllAsync<{ idx: number; list: string }>("SELECT variant AS idx, json_group_array(stop) AS list FROM (SELECT variant, stop FROM calls ORDER BY variant, position) GROUP BY variant", []);
  const stops = new Map(lists.map(({ idx, list }) => [idx, JSON.parse(list) as number[]]));
  const variants = (await db.getAllAsync<{ idx: number; id: string; line: string; destination: string; trips: string }>("SELECT idx, id, line, destination, trips FROM variants ORDER BY idx", []))
    .map(({ idx, trips, ...variant }) => ({ ...variant, trips: JSON.parse(trips) as number[], stops: stops.get(idx) ?? [] }));
  const [profiles] = await db.getAllAsync<{ list: string | null }>("SELECT group_concat(seconds) AS list FROM (SELECT seconds FROM profiles ORDER BY idx)", []);
  return { stops: allStops(db), variants, profiles: JSON.parse(`[${profiles?.list ?? ""}]`) as number[][] };
}

/** Qué servicios corren cada día. */
export function calendarOf(db: Db): Pick<StaticPackage, "days" | "special" | "approximate"> {
  const [meta] = db.getAllSync<{ days: string; special: string; approximate: string }>("SELECT days, special, approximate FROM meta", []);
  return { days: JSON.parse(meta?.days ?? "{}") as StaticPackage["days"], special: JSON.parse(meta?.special ?? "{}") as StaticPackage["special"], approximate: JSON.parse(meta?.approximate ?? "{}") as Record<string, number[]> };
}

/** Primero las numéricas, en orden de número; después las que empiezan con letra. */
export function compareLines(a: string, b: string): number {
  const letters = Number(/^\D/.test(a)) - Number(/^\D/.test(b));
  return letters || a.localeCompare(b, "es", { numeric: true });
}
