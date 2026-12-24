import { useQuery } from "@tanstack/react-query";
import { deleteDatabaseAsync, openDatabaseAsync, openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import Storage from "expo-sqlite/kv-store";
import { buildIndex, type SearchIndex } from "../lib/search";
import { allLines, allStops, importPackage, stopSchedule, type Stop, type StopSchedule } from "../lib/static-db";
import { downloadPackage, getStaticVersion } from "./api";
import { createStore, useStore } from "./store";

const KEY = "version-horarios";
const CHECK_EVERY_MS = 6 * 3_600_000;

/** Paradas, recorridos y horarios guardados en el teléfono. */
export interface StaticData {
  version: string;
  db: SQLiteDatabase;
  schedules: Map<string, StopSchedule | undefined>;
  stops?: Stop[];
  index?: SearchIndex;
}

const store = createStore<StaticData | undefined>(openSaved());

/** `undefined` hasta la primera descarga. */
export function useStaticData(): StaticData | undefined {
  return useStore(store);
}

/** Mantiene los datos al día mientras la app está abierta. */
export function useStaticSync() {
  return useQuery({ queryKey: ["horarios"], queryFn: sync, staleTime: CHECK_EVERY_MS, refetchInterval: CHECK_EVERY_MS });
}

function fileName(version: string): string {
  return `horarios-${version}.db`;
}

function openSaved(): StaticData | undefined {
  const version = Storage.getItemSync(KEY);
  if (!version) return undefined;
  try {
    const db = openDatabaseSync(fileName(version));
    db.getAllSync("SELECT generatedAt FROM meta", []);
    return { version, db, schedules: new Map() };
  } catch {
    // El archivo no está o se dañó: se vuelve a descargar.
    return undefined;
  }
}

/** Arma la base nueva en otro archivo y recién al final la cambia: si algo falla, queda la anterior. */
async function sync(): Promise<string> {
  const { version, path } = await getStaticVersion();
  const current = store.get();
  if (current?.version === version) return version;
  const json = await downloadPackage(path);
  await deleteDatabaseAsync(fileName(version)).catch(() => undefined);
  const db = await openDatabaseAsync(fileName(version));
  try {
    await importPackage(db, json);
  } catch (error) {
    await db.closeAsync();
    await deleteDatabaseAsync(fileName(version)).catch(() => undefined);
    throw error;
  }
  Storage.setItemSync(KEY, version);
  store.set({ version, db, schedules: new Map() });
  if (current) {
    await current.db.closeAsync();
    await deleteDatabaseAsync(fileName(current.version)).catch(() => undefined);
  }
  return version;
}

export function scheduleOf(data: StaticData | undefined, stopId: string): StopSchedule | undefined {
  if (!data) return undefined;
  if (!data.schedules.has(stopId)) data.schedules.set(stopId, stopSchedule(data.db, stopId));
  return data.schedules.get(stopId);
}

export function stopsIn(data: StaticData): Stop[] {
  return (data.stops ??= allStops(data.db));
}

export function searchIndexOf(data: StaticData): SearchIndex {
  return (data.index ??= buildIndex(stopsIn(data), allLines(data.db)));
}
