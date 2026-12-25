import { isSuburban } from "@ya-viene/shared";
import type { Stop } from "./static-db.ts";

export interface SearchIndex {
  lines: string[];
  stops: { stop: Stop; words: string[] }[];
}

export interface SearchResults {
  lines: string[];
  stops: Stop[];
}

const MAX_STOPS = 30;
const MAX_LINES = 12;
/** «Rivera y Soca», «Rivera esquina Soca» y «Rivera Soca» buscan lo mismo. */
const CONNECTORS = new Set(["y", "e", "esq", "esquina"]);
/** Como se escribe y como figura en los datos. */
const SYNONYMS: Record<string, string> = {
  avenida: "av", bulevar: "bv", bvar: "bv", camino: "cno", general: "gral", doctor: "dr", doctora: "dra", pasaje: "psje",
  rambla: "rbla", republica: "rep", boulevard: "bv", blvr: "bv", br: "bv", avda: "av", coronel: "cnel", capitan: "cap", ingeniero: "ing", arquitecto: "arq", profesor: "prof",
  maestra: "mtra", padre: "pdre", presidente: "pte", teniente: "tte", brigadier: "brig", escribano: "esc", continuacion: "cont",
};

export function words(text: string): string[] {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word && !CONNECTORS.has(word)).map((word) => SYNONYMS[word] ?? word);
}

export function buildIndex(stops: Stop[], lines: string[]): SearchIndex {
  return { lines, stops: stops.map((stop) => ({ stop, words: words(stop.name) })) };
}

/** Línea, número de parada o cruce de calles. Cada palabra puede estar a medio escribir. */
export function search(index: SearchIndex, text: string): SearchResults {
  const wanted = words(text);
  if (wanted.length === 0) return { lines: [], stops: [] };
  const code = wanted.join("");
  const lines = index.lines.filter((line) => line.toLowerCase().startsWith(code))
    .sort((a, b) => a.length - b.length).slice(0, MAX_LINES);
  const scored: { stop: Stop; score: number }[] = [];
  for (const { stop, words: known } of index.stops) {
    if (wanted.length === 1 && !isSuburban(stop.id) && stop.id.startsWith(code)) scored.push({ stop, score: stop.id === code ? 0 : 2 + stop.id.length });
    else if (wanted.every((word) => known.some((other) => other.startsWith(word)))) {
      // Primero los nombres donde lo buscado aparece como palabra completa.
      scored.push({ stop, score: 1 + (wanted.every((word) => known.includes(word)) ? 0 : 0.5) });
    }
  }
  scored.sort((a, b) => a.score - b.score || compare(a.stop.name, b.stop.name) || compare(a.stop.id, b.stop.id));
  return { lines, stops: scored.slice(0, MAX_STOPS).map(({ stop }) => stop) };
}

/** Comparación simple: con miles de resultados, la que respeta el idioma es lenta en Android. */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
