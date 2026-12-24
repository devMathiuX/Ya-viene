import { DatabaseSync } from "node:sqlite";
import type { Arrival, StaticPackage, StopArrivals } from "@ya-viene/shared";
import type { Db } from "../src/lib/static-db.ts";
import { importPackage } from "../src/lib/static-db.ts";

/** SQLite de Node con la forma del de Expo. */
export function memoryDb(): Db {
  const db = new DatabaseSync(":memory:");
  const all = <T>(sql: string, params: (string | number)[]) => db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
  return {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params) => db.prepare(sql).run(...params),
    getAllSync: all,
    getAllAsync: async (sql, params) => all(sql, params),
  };
}

/** Lunes 28/12/2026 hábil, jueves 31/12 con horario aproximado y viernes 1/1/2027 sin servicio conocido. */
export const PACKAGE: StaticPackage = {
  format: 2, source: "open-data", generatedAt: 1,
  stops: [
    { id: "3991", name: "Av Gral San Martin y Colorado", lng: -56.18, lat: -34.87 },
    { id: "103", name: "Av 8 de Octubre y Garibaldi", lng: -56.15, lat: -34.88 },
    { id: "1030", name: "Av Lezica y Niña", lng: -56.25, lat: -34.8 },
  ],
  variants: [
    { id: "1", line: "103", destination: "Aduana", stops: [0, 1, 2], shape: "", trips: [0, 18 * 3600, 0, 0, 0, 19 * 3600, 0, 0] },
    { id: "2", line: "103", destination: "Aduana", stops: [1, 2], shape: "", trips: [0, 18 * 3600 + 300, 0, 2] },
    { id: "3", line: "L22", destination: "Manga", stops: [2, 1], shape: "", trips: [0, 25 * 3600, 0, 1] },
    { id: "4", line: "103", destination: "Plaza España", stops: [2, 0], shape: "", trips: [0, 18 * 3600, 0, 1] },
  ],
  profiles: [[120, 180], [600], [240]],
  days: { "20261228": [0], "20261231": [0], "20270101": [] },
  special: { "20261231": [4 * 3600, 30 * 3600], "20270101": [4 * 3600, 30 * 3600] },
};

export async function loadedDb(data: StaticPackage = PACKAGE): Promise<Db> {
  const db = memoryDb();
  await importPackage(db, JSON.stringify(data));
  return db;
}

export const at = (time: string, day = "2026-12-28") => Date.parse(`${day}T${time}:00-03:00`);

export function reply(generatedAt: number, arrivals: Arrival[], extra: Partial<StopArrivals> = {}): StopArrivals {
  return { stopId: "103", generatedAt, updatedAt: generatedAt - 5_000, live: "ok", arrivals, ...extra };
}
