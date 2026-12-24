import { estimateEta, type Fix, type Profile } from "../arrivals/estimate.ts";
import { locateBus, type Path } from "../arrivals/path.ts";
import { busKey, parseTimestamp, type UpcomingBus, type Vehicle } from "../imm/types.ts";
import { percentile } from "./comun.ts";

export type LogRow =
  | { kind: "buses"; at: number; buses: Vehicle[] }
  | { kind: "upcoming"; at: number; buses: UpcomingBus[] }
  | { kind: "inicio" | "fin" | "error"; at: number };

export interface VariantInfo {
  path: Path;
  stopAlong: number;
  /** Horario teórico para el viaje que sale a esa hora ("HH:MM"), o el más cercano a `at`. */
  profile(departure: string | undefined, at: number): Profile | undefined;
}

export interface Prediction {
  source: "intendencia" | "propio";
  bus: string;
  at: number;
  /** Segundos anunciados. */
  eta: number;
  arrival: number;
  /** Segundos. Positivo: llegó más tarde que lo anunciado. */
  error: number;
}

export interface Comparison {
  arrivals: number;
  predictions: Prediction[];
  /** Anuncios sin arribo observado: no se pueden verificar. */
  unverified: Record<Prediction["source"], number>;
  /** Anuncios con eta 0 a más de 500 m: la API no tiene estimación. */
  emptyEta: number;
  ageS: { median: number | undefined; p90: number | undefined; over90: number; total: number };
}

const HORIZON_S = 600;
/** Un hueco mayor entre posiciones no permite fijar bien la hora de paso. */
const MAX_GAP_MS = 120_000;

interface Track {
  variant: string;
  departure: string | undefined;
  fixes: Fix[];
  /** Hora de recepción de cada posición, para no usar datos del futuro. */
  received: number[];
}

/** Hora de paso por la parada, interpolada entre las dos posiciones que la rodean. */
export function crossingTime(fixes: Fix[], stopAlong: number): number | undefined {
  for (let i = 1; i < fixes.length; i++) {
    const a = fixes[i - 1]!;
    const b = fixes[i]!;
    if (a.along < stopAlong && b.along >= stopAlong && b.at - a.at <= MAX_GAP_MS) {
      return a.at + ((stopAlong - a.along) / (b.along - a.along)) * (b.at - a.at);
    }
  }
  return undefined;
}

export function compare(rows: LogRow[], variants: Map<string, VariantInfo>): Comparison {
  const tracks = new Map<string, Track[]>();
  const ages: number[] = [];

  for (const row of rows) {
    if (row.kind !== "buses") continue;
    for (const bus of row.buses) {
      const at = parseTimestamp(bus.timestamp);
      if (!Number.isFinite(at)) continue;
      ages.push((row.at - at) / 1000);
      const variant = String(bus.lineVariantId);
      const info = variants.get(variant);
      if (!info) continue;
      const list = tracks.get(busKey(bus.busId)) ?? [];
      tracks.set(busKey(bus.busId), list);
      let track = list.at(-1);
      const last = track?.fixes.at(-1);
      if (last && at <= last.at) continue;
      const sameTrip = track?.variant === variant && track.departure === bus.frecuency && last && at - last.at < 10 * 60_000;
      const along = locateBus(info.path, bus.location.coordinates, sameTrip ? last.along : undefined);
      if (along === undefined) continue;
      if (!track || !sameTrip) {
        track = { variant, departure: bus.frecuency, fixes: [], received: [] };
        list.push(track);
      }
      track.fixes.push({ at, along });
      track.received.push(row.at);
    }
  }

  const end = rows.at(-1)?.at ?? 0;
  const predictions: Prediction[] = [];
  const unverified = { intendencia: 0, propio: 0 };
  let emptyEta = 0;
  let arrivals = 0;

  const add = (source: Prediction["source"], bus: string, at: number, eta: number, arrival: number | undefined) => {
    // Cerca del final solo se verían los que llegaron antes de lo previsto, y eso sesga el resultado.
    if (eta >= HORIZON_S || at + 2 * HORIZON_S * 1000 > end) return;
    if (arrival === undefined) unverified[source]++;
    else if (arrival >= at) predictions.push({ source, bus, at, eta, arrival, error: (arrival - at) / 1000 - eta });
  };

  for (const [bus, list] of tracks) {
    for (const track of list) {
      const info = variants.get(track.variant)!;
      const arrival = crossingTime(track.fixes, info.stopAlong);
      if (arrival !== undefined) arrivals++;
      const profile = info.profile(track.departure, track.fixes[0]!.at);
      if (!profile) continue;
      track.received.forEach((at, i) => {
        const eta = estimateEta(profile, info.stopAlong, track.fixes.slice(0, i + 1), at);
        if (eta !== undefined) add("propio", bus, at, eta, arrival);
      });
    }
  }

  for (const row of rows) {
    if (row.kind !== "upcoming") continue;
    for (const announced of row.buses) {
      if (announced.eta <= 0 && announced.distance > 500) {
        emptyEta++;
        continue;
      }
      const bus = busKey(announced.busId);
      const track = tracks.get(bus)?.find((t) =>
        t.variant === String(announced.lineVariantId) && t.fixes[0]!.at <= row.at && t.fixes.at(-1)!.at >= row.at - 60_000);
      const info = variants.get(String(announced.lineVariantId));
      add("intendencia", bus, row.at, announced.eta, track && info ? crossingTime(track.fixes, info.stopAlong) : undefined);
    }
  }

  return {
    arrivals,
    predictions,
    unverified,
    emptyEta,
    ageS: { median: percentile(ages, 50), p90: percentile(ages, 90), over90: ages.filter((a) => a > 90).length, total: ages.length },
  };
}

export interface Summary {
  anuncios: number;
  arribos: number;
  medianaMin: number | null;
  p90Min: number | null;
  sesgoMin: number | null;
  dentroDe2Min: number | null;
}

export function summarize(predictions: Prediction[]): Summary {
  const errors = predictions.map((p) => p.error / 60);
  const absolute = errors.map(Math.abs);
  const round = (value: number | undefined) => (value === undefined ? null : Math.round(value * 100) / 100);
  return {
    anuncios: predictions.length,
    arribos: new Set(predictions.map((p) => `${p.bus}@${p.arrival}`)).size,
    medianaMin: round(percentile(absolute, 50)),
    p90Min: round(percentile(absolute, 90)),
    sesgoMin: round(percentile(errors, 50)),
    dentroDe2Min: absolute.length ? round((100 * absolute.filter((e) => e <= 2).length) / absolute.length) : null,
  };
}

const MIN_ARRIVALS = 30;

export function verdict(summary: Summary): "cumple" | "no cumple" | "muestra insuficiente" {
  if (summary.medianaMin === null || summary.arribos < MIN_ARRIVALS) return "muestra insuficiente";
  return summary.medianaMin <= 2 ? "cumple" : "no cumple";
}
