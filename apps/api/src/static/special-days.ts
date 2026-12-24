/**
 * Horarios de las vísperas y los feriados. No están en los datos abiertos, pero la Intendencia los muestra en
 * https://montevideo.gub.uy/app/stm/horarios/ línea por línea: de dónde sale cada viaje, a dónde va y a qué hora.
 */
const PAGE_URL = "https://montevideo.gub.uy/app/stm/horarios/pages/resultado.xhtml";
const WEEKDAY_TYPE = 1;
const SUNDAY_TYPE = 3;
/** Los horarios especiales llevan números que no se anuncian: en diciembre de 2026, 27 y 28. */
const SPECIAL_TYPES = Array.from({ length: 57 }, (_, i) => i + 4);
/** Líneas que circulan todos los días. Alcanza con que una tenga el horario especial para encontrarlo. */
const PROBE_LINES = ["103", "158"];
const PARALLEL = 6;
const ATTEMPTS = 4;
const RETRY_MS = 3_000;
const WORKDAY_START_MIN = 4 * 60;
/** Los últimos ómnibus de la noche salen hasta esta hora. */
const NIGHT_END_MIN = 4 * 60 + 30;
/** Si nadie sale después de las 22, esa noche no hay servicio. */
const NIGHT_START_MIN = 22 * 60;

export interface PublishedTrip {
  line: string;
  /** 0 ida, 1 vuelta. */
  direction: number;
  from: string;
  to: string;
  /** Minutos desde la medianoche. En los horarios especiales, los de la madrugada siguiente pasan de las 24. */
  start: number;
  end: number;
}

export interface PublishedSchedules {
  /** Sirven para saber qué recorrido hace cada viaje, porque también están en los datos abiertos. */
  weekday: PublishedTrip[];
  sunday: PublishedTrip[];
  /** Fecha (AAAAMMDD) -> viajes de ese día. */
  special: Map<string, PublishedTrip[]>;
}

/** Un viaje de los datos abiertos: `times` en segundos, uno por parada desde `first`. */
export interface KnownTrip<V> {
  variant: V;
  line: string;
  first: number;
  times: number[];
}

/** `isSpecial` dice qué fechas interesan. Sin ninguna publicada, los mapas quedan vacíos. */
export async function downloadPublished(lines: string[], isSpecial: (date: string) => boolean, fetcher: typeof fetch = fetch, retryMs = RETRY_MS): Promise<PublishedSchedules> {
  const page = async (type: number, line: string) => {
    // Son cientos de páginas y el sitio a veces no contesta: una falla suelta no puede perder todo.
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetcher(`${PAGE_URL}?tipoDia=${type}&linea=${encodeURIComponent(line)}`, { signal: AbortSignal.timeout(40_000) });
        if (!response.ok) throw new Error(`Horarios especiales: HTTP ${response.status}`);
        return parsePage(await response.text(), line);
      } catch (error) {
        if (attempt === ATTEMPTS) throw error instanceof Error && error.cause instanceof Error ? error.cause : error;
        await new Promise((resolve) => setTimeout(resolve, attempt * retryMs));
      }
    }
  };
  const types = new Map<number, string>();
  await inParallel(SPECIAL_TYPES.flatMap((type) => PROBE_LINES.map((line) => ({ type, line }))), async ({ type, line }) => {
    const { special, since, trips } = await page(type, line);
    if (special && since && trips.length > 0 && isSpecial(since)) types.set(type, since);
  });
  const result: PublishedSchedules = { weekday: [], sunday: [], special: new Map() };
  if (types.size === 0) return result;
  const lists = new Map([[WEEKDAY_TYPE, result.weekday], [SUNDAY_TYPE, result.sunday]]);
  for (const [type, date] of types) {
    const list: PublishedTrip[] = [];
    lists.set(type, list);
    result.special.set(date, list);
  }
  await inParallel([...lists].flatMap(([type, list]) => lines.map((line) => ({ type, list, line }))), async ({ type, list, line }) => {
    list.push(...(await page(type, line)).trips);
  });
  for (const [date, trips] of result.special) result.special.set(date, placeNight(trips));
  return result;
}

/**
 * La página no aclara de qué noche es la madrugada. Si ese día hay ómnibus hasta tarde, es la que sigue. Si no los hay,
 * como el 24 de diciembre, es la anterior, que ya está en el horario común.
 */
export function placeNight(trips: PublishedTrip[]): PublishedTrip[] {
  if (!trips.some(({ start }) => start >= NIGHT_START_MIN)) return trips.filter(({ start }) => start >= WORKDAY_START_MIN);
  return trips.flatMap((trip) => {
    if (trip.start >= NIGHT_END_MIN) return [trip];
    // Desde las 4 rige el horario del día siguiente, que trae los mismos últimos viajes de la noche.
    return trip.start < WORKDAY_START_MIN ? [{ ...trip, start: trip.start + 1440, end: trip.end + 1440 }] : [];
  });
}

export function parsePage(html: string, line: string): { special: boolean; since: string | undefined; trips: PublishedTrip[] } {
  const [, day, month, year] = /Vigencia desde:\D*(\d\d)\.(\d\d)\.(\d{4})/.exec(html) ?? [];
  const trips: PublishedTrip[] = [];
  let direction = 0;
  for (const [, body] of html.matchAll(/<tbody id="[^"]*_data"[^>]*>(.*?)<\/tbody>/gs)) {
    for (const [, row] of body!.matchAll(/<tr data-ri[^>]*>(.*?)<\/tr>/gs)) {
      const [from, departure, arrival, to] = [...row!.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell]) => cell!.replace(/<[^>]*>/g, "").trim());
      const start = minutes(departure);
      const end = minutes(arrival);
      // Algunas filas de la página vienen sin hora.
      if (!from || !to || start === undefined || end === undefined) continue;
      trips.push({ line, direction, from, to, start, end: end < start ? end + 1440 : end });
    }
    direction++;
  }
  return { special: /Horario Especial/i.test(html), since: year && `${year}${month}${day}`, trips };
}

function minutes(clock: string | undefined): number | undefined {
  const [, hours, rest] = /^(\d\d):(\d\d)$/.exec(clock ?? "") ?? [];
  return hours && rest ? Number(hours) * 60 + Number(rest) : undefined;
}

/**
 * La página no dice qué recorrido hace cada viaje ni cuándo pasa por cada parada. Se averigua con los días comunes:
 * los viajes de una línea entre los mismos extremos ya se conocen parada por parada, y se toma el más parecido.
 */
export class TripMatcher<V> {
  readonly #known = new Map<string, { trip: KnownTrip<V>; start: number; end: number }[]>();

  learn(published: PublishedTrip[], trips: KnownTrip<V>[]): void {
    const byLine = new Map<string, KnownTrip<V>[]>();
    for (const trip of trips) {
      const list = byLine.get(trip.line);
      if (list) list.push(trip);
      else byLine.set(trip.line, [trip]);
    }
    for (const { start, end, ...rest } of published) {
      const same = (byLine.get(rest.line) ?? []).filter(({ times }) => apart(times[0]! / 60, start) <= 1 && apart(times.at(-1)! / 60, end) <= 3);
      // Si a esa hora salen dos recorridos distintos, no se sabe cuál es.
      if (same.length === 0 || same.some(({ variant }) => variant !== same[0]!.variant)) continue;
      const key = keyOf(rest);
      const list = this.#known.get(key);
      const item = { trip: same[0]!, start, end };
      if (list) list.push(item);
      else this.#known.set(key, [item]);
    }
  }

  /** El viaje con sus horas por parada, o `undefined` si ningún día común tiene uno entre esos extremos. */
  match(published: PublishedTrip): KnownTrip<V> | undefined {
    const duration = published.end - published.start;
    let best: { trip: KnownTrip<V>; start: number } | undefined;
    let least = Infinity;
    for (const item of this.#known.get(keyOf(published)) ?? []) {
      // Un minuto de diferencia en lo que dura pesa como una hora de diferencia en la salida.
      const difference = Math.abs(item.end - item.start - duration) + apart(item.start, published.start) / 60;
      if (difference >= least) continue;
      least = difference;
      best = item;
    }
    if (!best) return undefined;
    const { trip } = best;
    // Los datos abiertos pueden decir que sale un minuto antes o después que la página: esa diferencia se mantiene.
    const offset = Math.round(trip.times[0]! / 60 - best.start + 2160) % 1440 - 720;
    const shift = (published.start + offset) * 60 - trip.times[0]!;
    return { ...trip, times: trip.times.map((time) => time + shift) };
  }
}

function keyOf({ line, direction, from, to }: Pick<PublishedTrip, "line" | "direction" | "from" | "to">): string {
  return JSON.stringify([line, direction, from, to]);
}

/** Minutos entre dos horas del reloj, por el lado más corto. */
function apart(a: number, b: number): number {
  const difference = Math.abs(a - b) % 1440;
  return Math.min(difference, 1440 - difference);
}

async function inParallel<T>(items: T[], run: (item: T) => Promise<void>): Promise<void> {
  const queue = items.values();
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (const item of queue) await run(item);
  }));
}
