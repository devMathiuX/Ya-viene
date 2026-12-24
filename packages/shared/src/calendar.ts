/** Uruguay no usa horario de verano desde 2015. */
const URUGUAY_OFFSET_MS = -3 * 3_600_000;
export const DAY_MS = 86_400_000;

/** Fecha de Uruguay como AAAAMMDD. */
export function localDate(ms: number): string {
  return new Date(ms + URUGUAY_OFFSET_MS).toISOString().slice(0, 10).replaceAll("-", "");
}

/** Medianoche de Uruguay, en milisegundos. */
export function dayStart(date: string): number {
  return Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T00:00:00-03:00`);
}
