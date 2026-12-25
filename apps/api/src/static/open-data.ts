import type { LngLat } from "../arrivals/path.ts";
import { ZipReader } from "../gtfs/zip.ts";
import { DAY_MS, dayStart, localDate, type StaticPackage, type StaticVariant } from "@ya-viene/shared";
import { reason } from "../live/collector.ts";
import { download } from "./download.ts";
import { coveredDates, isSpecialDay, PackageBuilder, weekday, type BuildResult } from "./builder.ts";
import { addSuburban, copySuburban, downloadSuburban, NO_SUBURBAN, scheduleSuburban, type SuburbanData } from "./suburban.ts";
import { downloadPublished, TripMatcher, type KnownTrip, type PublishedSchedules } from "./special-days.ts";

/**
 * Datos abiertos de la Intendencia, sin credenciales. `cod_variante` es el `lineVariantId` de la API.
 * https://ckan.montevideo.gub.uy/dataset/horarios-de-omnibus-urbanos-por-parada-stm
 */
const TIMETABLE_URL = "https://datos-abiertos.montevideo.gub.uy/uptu_pasada_variante.zip";
const WFS_URL = "https://geoserver.montevideo.gub.uy/geoserver/ows?service=WFS&version=1.1.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeName=";
const HEADER = "tipo_dia;cod_variante;frecuencia;cod_ubic_parada;ordinal;hora;dia_anterior";

export interface OpenData {
  timetable: string;
  stops: { id: string; name: string; point: LngLat }[];
  variants: { id: string; line: string; destination: string; shape: LngLat[] }[];
  /** Horarios de feriados y vísperas, o por qué no se pudieron bajar. */
  published?: PublishedSchedules | string;
  /** Líneas suburbanas del Ministerio de Transporte, o por qué no se pudieron bajar. */
  suburban?: SuburbanData | string;
}

/** Aviso de que no se pudieron bajar los horarios de feriados y vísperas. */
export const NO_SPECIAL = "sin horarios especiales";

/** La hora describe el día en que sale el viaje, salvo en las filas que se unen más abajo. */
const WEEKDAY = 0;
const WEEKDAY_EARLY = 1;
const SATURDAY = 2;
const SUNDAY = 3;
const MONDAY_EARLY = 4;
const SATURDAY_EARLY = 5;
const SUNDAY_EARLY = 6;
/** Desde acá, un servicio por cada fecha con horario especial publicado. */
const FIRST_SPECIAL = 7;
const EARLY_MIN = 4 * 60;

interface Passes {
  ordinals: number[];
  minutes: number[];
}

export async function downloadOpenData(now: number, fetcher: typeof fetch = fetch): Promise<OpenData> {
  const layer = async <P>(name: string) => {
    const body = (await download(fetcher, WFS_URL + name, 120_000, (response) => response.json())) as { features: { geometry: { type: string; coordinates: unknown } | null; properties: P }[] };
    return body.features;
  };
  const [zip, stops, variants, suburban] = await Promise.all([
    download(fetcher, TIMETABLE_URL, 120_000, async (r) => new ZipReader(Buffer.from(await r.arrayBuffer()))),
    layer<{ cod_ubic_parada: number; desc_ubic_parada: string }>("imm:v_uptu_ubic_paradas_con_horarios_fid"),
    layer<{ cod_variante: number; desc_linea: string; desc_destino: string | null }>("imm:v_uptu_lsv_destinos"),
    // Otro agregado: si falla, los horarios del STM se publican igual.
    downloadSuburban(fetcher).catch(reason),
  ]);
  const csv = zip.names().find((name) => name.endsWith(".csv"));
  if (!csv) throw new Error("El horario abierto no trae un CSV");
  const today = localDate(now);
  const wanted = new Set(coveredDates(now).filter((date) => date >= today && isSpecialDay(date)));
  let published: OpenData["published"];
  if (wanted.size > 0) {
    const lines = [...new Set(variants.map(({ properties }) => properties.desc_linea.trim()))];
    // Es un agregado: si falla, los horarios comunes se publican igual.
    published = await downloadPublished(lines, (date) => wanted.has(date), fetcher).catch(reason);
  }
  return {
    suburban,
    ...(published === undefined ? {} : { published }),
    timetable: zip.text(csv)!,
    stops: stops.flatMap(({ geometry, properties: p }) =>
      geometry?.type === "Point" ? [{ id: String(p.cod_ubic_parada), name: p.desc_ubic_parada, point: geometry.coordinates as LngLat }] : []),
    variants: variants.flatMap(({ geometry, properties: p }) =>
      geometry?.type === "LineString" ? [{ id: String(p.cod_variante), line: p.desc_linea.trim(), destination: p.desc_destino ?? "", shape: geometry.coordinates as LngLat[] }] : []),
  };
}

/** `previous`: el paquete vigente, para conservar los suburbanos si esta vez no se pudieron bajar. */
export function buildFromOpenData(source: OpenData, now: number, previous?: StaticPackage): BuildResult {
  const stops = new Map(source.stops.map((stop) => [stop.id, stop]));
  const variants = new Map(source.variants.map((variant) => [variant.id, variant]));
  const { patterns, trips } = readTimetable(source.timetable);
  const builder = new PackageBuilder();
  const unknownStops = new Set<string>();
  let lostTrips = 0;
  const known: { service: number; trip: KnownTrip<StaticVariant> }[] = [];

  for (const [id, byDeparture] of trips) {
    const variant = variants.get(id);
    if (!variant) {
      lostTrips += byDeparture.size;
      continue;
    }
    // Las paradas sin ubicación publicada se omiten; el resto del viaje sirve igual.
    const pattern = patterns.get(id)!;
    const position = new Map<number, number>();
    const route: OpenData["stops"] = [];
    for (const ordinal of [...pattern.keys()].sort((a, b) => a - b)) {
      const stop = stops.get(pattern.get(ordinal)!);
      if (stop) position.set(ordinal, route.push(stop) - 1);
      else unknownStops.add(pattern.get(ordinal)!);
    }
    if (route.length < 2) {
      lostTrips += byDeparture.size;
      continue;
    }
    const target = builder.addVariant(id, variant.line, variant.destination, route, variant.shape);
    for (const groups of byDeparture.values()) {
      for (const { service, passes } of joinPasses(groups)) {
        const located = passes.ordinals.flatMap((ordinal, i) => (position.has(ordinal) ? [i] : []));
        if (located.length === 0) continue;
        const first = position.get(passes.ordinals[located[0]!]!)!;
        const consecutive = located.every((i, n) => position.get(passes.ordinals[i]!) === first + n);
        if (!consecutive) {
          lostTrips++;
          continue;
        }
        const times = located.map((i) => passes.minutes[i]! * 60);
        builder.addTrip(target, service, first, times);
        known.push({ service, trip: { variant: target, line: variant.line, first, times } });
      }
    }
  }

  const warnings: string[] = [];
  if (unknownStops.size) warnings.push(`${unknownStops.size} paradas sin ubicación publicada`);
  if (lostTrips) warnings.push(`${lostTrips} viajes sin recorrido utilizable`);

  const special = new Map<string, number>();
  if (typeof source.published === "string") warnings.push(`${NO_SPECIAL} (${source.published})`);
  else if (source.published && source.published.special.size > 0) {
    const { published } = source;
    const matcher = new TripMatcher<StaticVariant>();
    const of = (...services: number[]) => known.filter(({ service }) => services.includes(service)).map(({ trip }) => trip);
    matcher.learn(published.weekday, of(WEEKDAY, WEEKDAY_EARLY));
    matcher.learn(published.sunday, of(SUNDAY, SUNDAY_EARLY));
    for (const [date, trips] of published.special) {
      const matched = trips.flatMap((trip) => matcher.match(trip) ?? []);
      warnings.push(`${date}: ${matched.length} de ${trips.length} viajes del horario especial`);
      // Con muchos viajes sin reconocer, es más honesto avisar que el horario es aproximado.
      if (matched.length < trips.length * 0.8) continue;
      const service = FIRST_SPECIAL + special.size;
      special.set(date, service);
      for (const { variant, first, times } of matched) builder.addTrip(variant, service, first, times);
    }
  }

  let suburbanUntil: string | undefined;
  if (source.suburban !== undefined) {
    try {
      if (typeof source.suburban === "string") throw new Error(source.suburban);
      const added = addSuburban(builder, source.suburban);
      suburbanUntil = added.until;
      warnings.push(...added.warnings);
    } catch (error) {
      suburbanUntil = previous && copySuburban(builder, previous);
      warnings.push(`${NO_SUBURBAN} (${reason(error)})`);
    }
  }

  /** Lo que sale desde las 4. */
  const daytime = (date: string): number[] => {
    const published = special.get(date);
    if (published !== undefined) return [published];
    const estimate = isSpecialDay(date) ? estimateSpecial(date, special) : undefined;
    return estimate ?? [weekday(date) === 5 ? SATURDAY : weekday(date) === 6 ? SUNDAY : WEEKDAY];
  };
  // La madrugada del lunes tiene horario propio; por eso la común es de martes a viernes.
  const early = [MONDAY_EARLY, ...Array<number>(4).fill(WEEKDAY_EARLY), SATURDAY_EARLY, SUNDAY_EARLY];
  const runs = (date: string) => {
    // La madrugada es el final del día de trabajo anterior: un horario especial ya la trae.
    const yesterday = localDate(dayStart(date) - DAY_MS);
    const before = daytime(yesterday);
    // En las noches de las fiestas casi no hay ómnibus.
    const quiet = before.length === 0 || ["1224", "1231"].includes(yesterday.slice(4));
    return quiet || before[0]! >= FIRST_SPECIAL ? daytime(date) : [...daytime(date), early[weekday(date)]!];
  };
  const data = builder.finish("open-data", now, runs, (date) => special.has(date));
  if (suburbanUntil) scheduleSuburban(data, suburbanUntil);
  return { data, warnings };
}

/** Mientras no se publica el horario de un día especial, lo más parecido. `undefined`: el del día de la semana. */
function estimateSpecial(date: string, special: Map<string, number>): number[] | undefined {
  const day = date.slice(4);
  // El 1 de enero y el 1 de mayo casi no hay ómnibus: un horario de domingo sería engañoso.
  if (day === "0101" || day === "0501") return [];
  if (day === "1224") return undefined;
  if (day === "1231") {
    const christmasEve = special.get(`${date.slice(0, 4)}1224`);
    return christmasEve === undefined ? undefined : [christmasEve];
  }
  return [SUNDAY];
}

/** Variante -> hora de salida -> tipo de día y marca -> pasadas. */
type Trips = Map<string, Map<string, Map<string, Passes>>>;

function readTimetable(text: string): { patterns: Map<string, Map<number, string>>; trips: Trips } {
  const patterns = new Map<string, Map<number, string>>();
  const trips: Trips = new Map();
  let at = text.indexOf("\n") + 1;
  if (text.slice(0, at).replace("\ufeff", "").trim() !== HEADER) throw new Error("El horario abierto cambió de columnas");
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const [day, variant, departure, stop, ordinalText, time, marker] = text.slice(at, end).trim().split(";");
    at = end + 1;
    if (marker === undefined) continue;
    const ordinal = Number(ordinalText);
    const clock = Number(time);
    const minutes = Math.floor(clock / 100) * 60 + (clock % 100);
    if (!Number.isInteger(ordinal) || !(minutes >= 0 && minutes < 1440) || !"123".includes(day!) || !"NS*".includes(marker)) {
      throw new Error("El horario abierto tiene una fila inesperada");
    }
    entry(patterns, variant!, () => new Map()).set(ordinal, stop!);
    const passes = entry(entry(entry(trips, variant!, () => new Map()), departure!, () => new Map()), day! + marker, (): Passes => ({ ordinals: [], minutes: [] }));
    passes.ordinals.push(ordinal);
    passes.minutes.push(minutes);
  }
  return { patterns, trips };
}

/**
 * La fuente reparte por día calendario los viajes que cruzan la medianoche. Acá vuelven a ser uno solo,
 * con horas mayores a 24:00 y el servicio del día en que salen.
 */
function joinPasses(groups: Map<string, Passes>): { service: number; passes: Passes }[] {
  const sorted = new Map([...groups].map(([key, passes]) => [key, sortPasses(passes)]));
  const trips: { service: number; passes: Passes }[] = [];
  /** Une la cola al viaje de la noche anterior. Devuelve si pudo. */
  const attach = (head: { passes: Passes } | undefined, tail: Passes): boolean => {
    if (!head || head.passes.ordinals.at(-1)! + 1 !== tail.ordinals[0]) return false;
    head.passes = {
      ordinals: [...head.passes.ordinals, ...tail.ordinals],
      minutes: [...head.passes.minutes, ...tail.minutes.map((m) => m + 1440)],
    };
    return true;
  };
  const add = (key: string, service: (first: number) => number) => {
    const passes = sorted.get(key);
    if (!passes) return undefined;
    const trip = { service: service(passes.minutes[0]!), passes };
    trips.push(trip);
    return trip;
  };

  const saturdayAt = (first: number) => (first < EARLY_MIN ? SATURDAY_EARLY : SATURDAY);
  const sundayAt = (first: number) => (first < EARLY_MIN ? SUNDAY_EARLY : SUNDAY);
  // El viaje de un día hábil ya viene entero, así que su cola del sábado ("2S") está repetida.
  const workday = add("1N", (first) => (first < EARLY_MIN ? WEEKDAY_EARLY : WEEKDAY));
  if (!workday || workday.passes.minutes.at(-1)! < 1440) add("2S", saturdayAt);
  const saturday = add("2N", saturdayAt);
  const sunday = add("3N", sundayAt);
  const sundayTail = sorted.get("3S");
  if (sundayTail && !attach(saturday, sundayTail)) add("3S", sundayAt);
  const mondayTail = sorted.get("3*");
  if (mondayTail && !attach(sunday, mondayTail)) add("3*", () => MONDAY_EARLY);
  add("1S", () => WEEKDAY_EARLY);
  return trips;
}

function sortPasses(passes: Passes): Passes {
  const order = passes.ordinals.map((_, i) => i).sort((a, b) => passes.ordinals[a]! - passes.ordinals[b]!);
  const minutes: number[] = [];
  for (const i of order) {
    const previous = minutes.at(-1);
    const value = passes.minutes[i]!;
    // Una caída de más de 12 horas es el cruce de la medianoche.
    minutes.push(previous !== undefined && value < (previous % 1440) - 720 ? value + 1440 : value + (previous !== undefined && previous >= 1440 ? 1440 : 0));
  }
  return { ordinals: order.map((i) => passes.ordinals[i]!), minutes };
}

function entry<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}
