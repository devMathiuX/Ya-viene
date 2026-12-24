export const MAX_POSITION_AGE_MS = 90_000;
/** Un ómnibus a esta distancia pasada la parada todavía puede estar levantando gente. */
export const PASSED_TOLERANCE_M = 20;
const PACE_WINDOW_MS = 6 * 60_000;
const MIN_PACE_SPAN_MS = 90_000;

/** Horario teórico de un viaje: distancia y segundos en cada parada, ambos crecientes. */
export interface Profile {
  along: number[];
  seconds: number[];
}

export interface Fix {
  /** Milisegundos. */
  at: number;
  along: number;
}

/** Segundos teóricos en un punto del recorrido, por interpolación entre paradas. */
export function secondsAt(profile: Profile, along: number): number {
  const { along: xs, seconds: ys } = profile;
  if (along <= xs[0]!) return ys[0]!;
  for (let i = 1; i < xs.length; i++) {
    if (along <= xs[i]!) {
      const span = xs[i]! - xs[i - 1]!;
      return span === 0 ? ys[i]! : ys[i - 1]! + ((along - xs[i - 1]!) / span) * (ys[i]! - ys[i - 1]!);
    }
  }
  return ys.at(-1)!;
}

/**
 * Relación entre tiempo real y teórico en los últimos minutos: 1,3 es 30 % más lento.
 * Se mezcla con 1 para que un semáforo largo no dispare la estimación.
 */
export function recentPace(profile: Profile, fixes: Fix[]): number {
  const last = fixes.at(-1);
  if (!last) return 1;
  const first = fixes.find((f) => f.at >= last.at - PACE_WINDOW_MS)!;
  const real = (last.at - first.at) / 1000;
  const planned = secondsAt(profile, last.along) - secondsAt(profile, first.along);
  if (last.at - first.at < MIN_PACE_SPAN_MS || planned <= 0) return 1;
  const weight = Math.min(1, real / (PACE_WINDOW_MS / 1000)) * 0.5;
  return 1 + weight * (Math.min(2, Math.max(0.5, real / planned)) - 1);
}

/**
 * Segundos que faltan desde `now` hasta la parada.
 * `undefined` si no se puede afirmar nada: posición vieja o el ómnibus ya pasó.
 */
export function estimateEta(profile: Profile, stopAlong: number, fixes: Fix[], now: number): number | undefined {
  const last = fixes.at(-1);
  if (!last || now - last.at > MAX_POSITION_AGE_MS) return undefined;
  if (last.along > stopAlong + PASSED_TOLERANCE_M) return undefined;
  const planned = Math.max(0, secondsAt(profile, stopAlong) - secondsAt(profile, last.along));
  return Math.max(0, planned * recentPace(profile, fixes) - (now - last.at) / 1000);
}
