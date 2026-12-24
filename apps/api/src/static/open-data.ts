import type { LngLat } from "../arrivals/path.ts";
import { ZipReader } from "../gtfs/zip.ts";
import { PackageBuilder, weekday, type BuildResult } from "./builder.ts";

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
}

/** La hora describe el día en que sale el viaje, salvo en las filas que se unen más abajo. */
const WEEKDAY = 0;
const WEEKDAY_EARLY = 1;
const SATURDAY = 2;
const SUNDAY = 3;
const MONDAY_EARLY = 4;
const EARLY_MIN = 4 * 60;

interface Passes {
  ordinals: number[];
  minutes: number[];
}

export async function downloadOpenData(fetcher: typeof fetch = fetch): Promise<OpenData> {
  const get = async (url: string) => {
    const response = await fetcher(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Datos abiertos: HTTP ${response.status}`);
    return response;
  };
  const layer = async <P>(name: string) => {
    const body = (await (await get(WFS_URL + name)).json()) as { features: { geometry: { type: string; coordinates: unknown } | null; properties: P }[] };
    return body.features;
  };
  const [zip, stops, variants] = await Promise.all([
    get(TIMETABLE_URL).then(async (r) => new ZipReader(Buffer.from(await r.arrayBuffer()))),
    layer<{ cod_ubic_parada: number; desc_ubic_parada: string }>("imm:v_uptu_ubic_paradas_con_horarios_fid"),
    layer<{ cod_variante: number; desc_linea: string; desc_destino: string | null }>("imm:v_uptu_lsv_destinos"),
  ]);
  const csv = zip.names().find((name) => name.endsWith(".csv"));
  if (!csv) throw new Error("El horario abierto no trae un CSV");
  return {
    timetable: zip.text(csv)!,
    stops: stops.flatMap(({ geometry, properties: p }) =>
      geometry?.type === "Point" ? [{ id: String(p.cod_ubic_parada), name: p.desc_ubic_parada, point: geometry.coordinates as LngLat }] : []),
    variants: variants.flatMap(({ geometry, properties: p }) =>
      geometry?.type === "LineString" ? [{ id: String(p.cod_variante), line: p.desc_linea.trim(), destination: p.desc_destino ?? "", shape: geometry.coordinates as LngLat[] }] : []),
  };
}

export function buildFromOpenData(source: OpenData, now: number): BuildResult {
  const stops = new Map(source.stops.map((stop) => [stop.id, stop]));
  const variants = new Map(source.variants.map((variant) => [variant.id, variant]));
  const { patterns, trips } = readTimetable(source.timetable);
  const builder = new PackageBuilder();
  const unknownStops = new Set<string>();
  let lostTrips = 0;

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
        const known = passes.ordinals.flatMap((ordinal, i) => (position.has(ordinal) ? [i] : []));
        if (known.length === 0) continue;
        const first = position.get(passes.ordinals[known[0]!]!)!;
        const consecutive = known.every((i, n) => position.get(passes.ordinals[i]!) === first + n);
        if (consecutive) builder.addTrip(target, service, first, known.map((i) => passes.minutes[i]! * 60));
        else lostTrips++;
      }
    }
  }

  const warnings: string[] = [];
  if (unknownStops.size) warnings.push(`${unknownStops.size} paradas sin ubicación publicada`);
  if (lostTrips) warnings.push(`${lostTrips} viajes sin recorrido utilizable`);
  // La madrugada del lunes tiene horario propio; por eso el servicio común de madrugada es de martes a viernes.
  const byWeekday = [[WEEKDAY, MONDAY_EARLY], ...Array<number[]>(4).fill([WEEKDAY, WEEKDAY_EARLY]), [SATURDAY], [SUNDAY]];
  return { data: builder.finish("open-data", now, (date) => byWeekday[weekday(date)]!, () => false), warnings };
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

  // El viaje de un día hábil ya viene entero, así que su cola del sábado ("2S") está repetida.
  const workday = add("1N", (first) => (first < EARLY_MIN ? WEEKDAY_EARLY : WEEKDAY));
  if (!workday || workday.passes.minutes.at(-1)! < 1440) add("2S", () => SATURDAY);
  const saturday = add("2N", () => SATURDAY);
  const sunday = add("3N", () => SUNDAY);
  const sundayTail = sorted.get("3S");
  if (sundayTail && !attach(saturday, sundayTail)) add("3S", () => SUNDAY);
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
