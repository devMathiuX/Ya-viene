export interface WeeklyService {
  /** De lunes a domingo. */
  days: boolean[];
  /** AAAAMMDD, ambos inclusive. */
  start: string;
  end: string;
}

/** Uruguay no usa horario de verano desde 2015. */
const URUGUAY_OFFSET_MS = -3 * 3_600_000;
const DAY_MS = 86_400_000;

/** Fecha de Uruguay como AAAAMMDD. */
export function localDate(ms: number): string {
  return new Date(ms + URUGUAY_OFFSET_MS).toISOString().slice(0, 10).replaceAll("-", "");
}

/** Medianoche de Uruguay, en milisegundos. */
export function dayStart(date: string): number {
  return Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T00:00:00-03:00`);
}

/** "25:10:00" son 90.600 segundos desde el inicio del día de servicio. */
export function parseGtfsTime(value: string): number {
  const match = /^(\d{1,3}):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return Number.NaN;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Momento de una salida "HH:MM": el más cercano a `at`, que puede ser de ayer o de mañana. Sin hora, `at`. */
export function departureTime(value: string | undefined, at: number): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!match) return at;
  const today = dayStart(localDate(at)) + (Number(match[1]) * 60 + Number(match[2])) * 60_000;
  return [today - DAY_MS, today, today + DAY_MS].reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
}

export class ServiceCalendar {
  readonly #weekly: Map<string, WeeklyService>;
  /** servicio -> fecha -> 1 agregado, 2 quitado */
  readonly #exceptions: Map<string, Map<string, 1 | 2>>;

  constructor(weekly: Map<string, WeeklyService>, exceptions: Map<string, Map<string, 1 | 2>> = new Map()) {
    this.#weekly = weekly;
    this.#exceptions = exceptions;
  }

  /** ¿Hay servicio en esa fecha? Las excepciones (feriados) mandan sobre el calendario semanal. */
  runs(service: string, date: string): boolean {
    const exception = this.#exceptions.get(service)?.get(date);
    if (exception) return exception === 1;
    const weekly = this.#weekly.get(service);
    if (!weekly || date < weekly.start || date > weekly.end) return false;
    const weekday = (new Date(dayStart(date)).getUTCDay() + 6) % 7;
    return weekly.days[weekday] === true;
  }

  /**
   * Días de servicio que pueden tener viajes en curso: el de hoy y el de ayer,
   * porque un viaje de las 25:10 pertenece al día anterior.
   */
  serviceDates(ms: number): string[] {
    return [localDate(ms), localDate(ms - DAY_MS)];
  }

  exceptionDates(): string[] {
    return [...new Set([...this.#exceptions.values()].flatMap((dates) => [...dates.keys()]))].sort();
  }
}
