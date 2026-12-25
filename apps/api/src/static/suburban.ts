import { decodePolyline, isSuburban, SUBURBAN_PREFIX, TRIP_FIELDS, type StaticPackage } from "@ya-viene/shared";
import { distanceM, Path, type LngLat } from "../arrivals/path.ts";
import { Feed, type StopTime } from "../gtfs/feed.ts";
import { ZipReader } from "../gtfs/zip.ts";
import { isSpecialDay, weekday, type PackageBuilder } from "./builder.ts";
import { download } from "./download.ts";

/**
 * Líneas suburbanas de Canelones y San José: horarios y recorridos que publica el Ministerio de Transporte y Obras Públicas.
 * El nombre de los archivos cambia en cada edición, así que la dirección se le pide al catálogo.
 */
const CATALOG = "https://catalogodatos.gub.uy/api/3/action/package_show?id=ministerio-de-transporte-y-obras-publicas-";
const TIMETABLE = "horarios-de-omnibus-en-lineas-interdepartamentales";
const ROUTES = "recorridos-omnibus-suburbanos";

/** Aviso de que no se pudieron bajar: se siguen usando los de la edición anterior. */
export const NO_SUBURBAN = "suburbanos sin renovar";

/** Lejos de los números de servicio del STM. */
const WEEKDAY = 1000;
const SATURDAY = 1001;
const SUNDAY = 1002;

/** En septiembre de 2026 eran 7.560. Con muchos menos, algo falló en la fuente. */
const MIN_TRIPS = 4_500;

/** Los recorridos del Ministerio están dibujados con menos cuidado que los del STM. */
const MAX_OFFSET_M = 150;
/** Saltear una parada cuesta más que cualquier desvío aceptado. */
const MISS_COST = 200;
/** Parte de las paradas que se pueden saltear sin descartar el trazo. */
const MAX_MISSED = 0.15;
/** Un trazo que da muchas más vueltas que sus paradas está mal armado en la fuente. */
const MAX_DETOUR = 1.6;
const MAX_JUMP_M = 3_000;
/** Metros que puede retroceder una parada respecto de la anterior, por imprecisión. */
const BACK_M = 50;
/** Una parada del Ministerio y una del STM así de cerca, con el mismo sentido, son la misma. */
const SAME_STOP_M = 40;
/** Alrededor de una parada, para saber hacia dónde va el ómnibus. */
const HEADING_M = 30;

export interface SuburbanData {
  gtfs: Buffer;
  /** Variante del Ministerio, igual al `route_id` del GTFS, y los tramos de su trazo. */
  shapes: Map<string, LngLat[][]>;
}

export async function downloadSuburban(fetcher: typeof fetch = fetch): Promise<SuburbanData> {
  const resource = async (dataset: string, matches: (name: string, format: string) => boolean) => {
    const { result } = (await download(fetcher, CATALOG + dataset, 60_000, (r) => r.json())) as { result: { resources: { name: string; format: string; url: string }[] } };
    const found = result.resources.find(({ name, format }) => matches(name, format));
    if (!found) throw new Error(`El catálogo no tiene el archivo de ${dataset}`);
    return found.url;
  };
  const [gtfs, kml] = await Promise.all([
    resource(TIMETABLE, (name, format) => /GTFS/i.test(name) && /ZIP/i.test(format)).then((url) => download(fetcher, url, 120_000, async (r) => Buffer.from(await r.arrayBuffer()))),
    resource(ROUTES, (_, format) => /KML/i.test(format)).then((url) => download(fetcher, url, 120_000, (r) => r.text())),
  ]);
  // Un archivo dañado tiene que fallar acá, con la descarga, y no al armar los horarios.
  new ZipReader(gtfs);
  return { gtfs, shapes: readShapes(kml) };
}

export function readShapes(kml: string): Map<string, LngLat[][]> {
  const shapes = new Map<string, LngLat[][]>();
  for (const [placemark] of kml.matchAll(/<Placemark[\s\S]*?<\/Placemark>/g)) {
    const id = /name="Variante">\s*(\d+)/.exec(placemark)?.[1];
    if (!id || shapes.has(id)) continue;
    const parts = [...placemark.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/g)].map(([, text]) =>
      text!.trim().split(/\s+/).map((point): LngLat => {
        const [lng, lat] = point.split(",").map(Number);
        return [lng!, lat!];
      }).filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)))
      .filter((part) => part.length > 1);
    if (parts.length > 0) shapes.set(id, parts);
  }
  return shapes;
}

/**
 * Algunos recorridos vienen cortados en tramos desordenados o al revés. Se arma empezando por el que nace más cerca de
 * la primera parada, y cada uno sigue por el extremo suelto más cercano.
 */
function joinParts(parts: LngLat[][], start: LngLat): LngLat[] {
  const rest = [...parts];
  const points: LngLat[] = [];
  while (rest.length > 0) {
    const from = points.at(-1) ?? start;
    let best = { at: 0, flip: false, gap: Infinity };
    rest.forEach((part, at) => {
      const [head, tail] = [distanceM(from, part[0]!), distanceM(from, part.at(-1)!)];
      if (head < best.gap) best = { at, flip: false, gap: head };
      if (tail < best.gap) best = { at, flip: true, gap: tail };
    });
    const [part] = rest.splice(best.at, 1);
    points.push(...(best.flip ? part!.toReversed() : part!));
  }
  return points;
}

interface Located {
  path: Path;
  along: number[];
}

/** El trazo que mejor pasa por las paradas, en orden, o `undefined` si ninguno sirve. */
export function fitPath(parts: LngLat[][], stops: LngLat[]): Located | undefined {
  const options = [parts.flat(), ...(parts.length > 1 ? [joinParts(parts, stops[0]!)] : [])];
  const direct = stops.reduce((sum, stop, i) => sum + (i === 0 ? 0 : distanceM(stops[i - 1]!, stop)), 0);
  let best: (Located & { cost: number }) | undefined;
  for (const points of options) {
    const path = new Path(points);
    const found = followStops(path, stops);
    if (!found || found.along.at(-1)! - found.along[0]! > direct * MAX_DETOUR || (best && best.cost <= found.cost)) continue;
    // A veces el trazo sigue después de la última parada, o empieza mucho antes: esa parte no es del viaje.
    const start = found.along[0]!;
    const used = path.slice(start, found.along.at(-1)!);
    // Un salto así une dos tramos que no van juntos.
    if (used.some((point, i) => i > 0 && distanceM(used[i - 1]!, point) > MAX_JUMP_M)) continue;
    best = { path: new Path(used), along: found.along.map((meters) => meters - start), cost: found.cost };
  }
  return best;
}

interface Step {
  along: number;
  cost: number;
  missed: number;
  stop: number;
  previous: Step | undefined;
}

/**
 * Como `locateStops`, pero tolera trazos imprecisos: una parada lejos del recorrido se saltea y se ubica en proporción a
 * sus vecinas. Entre todas las secuencias que avanzan, elige la de menor desvío.
 */
function followStops(path: Path, stops: LngLat[]): { along: number[]; cost: number } | undefined {
  let steps: Step[] = [{ along: 0, cost: 0, missed: 0, stop: -1, previous: undefined }];
  stops.forEach((stop, i) => {
    const next: Step[] = steps.map((step) => ({ ...step, cost: step.cost + MISS_COST, missed: step.missed + 1 }));
    for (const { along, offset } of path.hits(stop, MAX_OFFSET_M)) {
      let from: Step | undefined;
      for (const step of steps) if (step.along <= along + BACK_M && (!from || step.cost < from.cost)) from = step;
      if (from) next.push({ along: Math.max(along, from.along), cost: from.cost + offset, missed: from.missed, stop: i, previous: from });
    }
    // Llegar más lejos y con más desvío nunca conviene.
    next.sort((a, b) => a.along - b.along || a.cost - b.cost);
    let least = Infinity;
    steps = next.filter(({ cost }) => cost < least && ((least = cost), true));
  });
  const last = steps.reduce((a, b) => (b.cost < a.cost ? b : a));
  if (last.missed > stops.length * MAX_MISSED) return undefined;
  const along = stops.map(() => Number.NaN);
  for (let step: Step | undefined = last; step && step.stop >= 0; step = step.previous) along[step.stop] = step.along;
  // Las que quedaron afuera, en las puntas, van al principio o al final del trazo.
  if (Number.isNaN(along[0]!)) along[0] = 0;
  if (Number.isNaN(along.at(-1)!)) along[along.length - 1] = path.length;
  let from = 0;
  for (let to = 1; to < along.length; to++) {
    if (Number.isNaN(along[to]!)) continue;
    for (let i = from + 1; i < to; i++) along[i] = along[from]! + ((i - from) / (to - from)) * (along[to]! - along[from]!);
    from = to;
  }
  return { along, cost: last.cost };
}

/** Suma los suburbanos a un paquete en armado que ya tiene los recorridos del STM. Devuelve hasta qué día vale el horario. */
export function addSuburban(builder: PackageBuilder, { gtfs, shapes }: SuburbanData, minTrips = MIN_TRIPS): { until: string; warnings: string[] } {
  const feed = new Feed(gtfs);
  const times = feed.stopTimes(new Set(feed.trips.keys()));
  const service = new Map([...new Set([...feed.trips.values()].map((trip) => trip.service))].map((id) => [id, serviceOf(feed, id)]));
  const groups = new Map<string, { route: string; stops: string[]; trips: { service: number; times: StopTime[] }[] }>();
  let lost = 0;
  for (const trip of feed.trips.values()) {
    const list = times.get(trip.id) ?? [];
    const day = service.get(trip.service);
    // Sin la primera hora o la última no hay entre qué estimar.
    if (day === undefined || list.length < 2 || Number.isNaN(list[0]!.arrival) || Number.isNaN(list.at(-1)!.arrival) || list.some(({ stop }) => !feed.stops.has(stop))) {
      lost++;
      continue;
    }
    const stops = list.map(({ stop }) => stop);
    const key = `${trip.route}/${stops.join()}`;
    const group = groups.get(key) ?? { route: trip.route, stops, trips: [] };
    group.trips.push({ service: day, times: list });
    groups.set(key, group);
  }
  if (feed.trips.size - lost < minTrips) throw new Error("El horario suburbano vino incompleto");

  let undrawn = 0;
  const routes = [...groups.values()].map((group) => {
    const points = group.stops.map((id) => feed.stops.get(id)!.point);
    const drawn = shapes.get(group.route);
    const fit = drawn && fitPath(drawn, points);
    if (fit) return { ...group, ...fit };
    undrawn++;
    // Sin un trazo que pase por las paradas, se unen con rectas.
    const straight = new Path(points);
    let length = 0;
    return { ...group, path: straight, along: points.map((point, i) => (length += i === 0 ? 0 : distanceM(points[i - 1]!, point))) };
  });

  const sameStop = matchStops(builder, routes.map(({ stops, path, along }) => ({ path, along, stops: stops.map((id) => ({ id, point: feed.stops.get(id)!.point })) })));
  const used = new Map<string, number>();
  for (const { route, stops, trips, path, along } of routes) {
    const count = (used.get(route) ?? 0) + 1;
    used.set(route, count);
    const taken = new Set<string>();
    const located = stops.map((id) => {
      const known = sameStop.get(id);
      const { name, description, point } = feed.stops.get(id)!;
      // Dos paradas seguidas del mismo viaje no pueden terminar siendo la misma.
      if (known && !taken.has(known.id)) {
        taken.add(known.id);
        return known;
      }
      return { id: SUBURBAN_PREFIX + id, name: stopName(name, description), point };
    });
    const variant = builder.addVariant(`${SUBURBAN_PREFIX}${route}${count > 1 ? `-${count}` : ""}`, feed.routes.get(route) ?? "", destinationName(feed.routeNames.get(route) ?? ""), located, path.points);
    for (const trip of trips) builder.addTrip(variant, trip.service, 0, fillTimes(trip.times.map(({ arrival }) => arrival), along));
  }
  const warnings = [`${feed.trips.size - lost} viajes suburbanos hasta el ${feed.validity.end}`];
  if (lost) warnings.push(`${lost} viajes suburbanos sin horario utilizable`);
  if (undrawn) warnings.push(`${undrawn} recorridos suburbanos sin trazo utilizable`);
  return { until: feed.validity.end, warnings };
}

/** Repite los suburbanos de un paquete anterior, para no perderlos cuando el sitio del Ministerio no contesta. */
export function copySuburban(builder: PackageBuilder, previous: StaticPackage): string | undefined {
  if (!previous.suburbanUntil) return undefined;
  for (const variant of previous.variants) {
    if (!isSuburban(variant.id)) continue;
    const stops = variant.stops.map((i) => previous.stops[i]!).map(({ id, name, lng, lat }) => ({ id, name, point: [lng, lat] as const }));
    const copy = builder.addVariant(variant.id, variant.line, variant.destination, stops, decodePolyline(variant.shape));
    for (let i = 0; i < variant.trips.length; i += TRIP_FIELDS) {
      const [service, start, first, profile] = variant.trips.slice(i, i + TRIP_FIELDS) as [number, number, number, number];
      let at = start;
      builder.addTrip(copy, service, first, [start, ...previous.profiles[profile]!.map((delta) => (at += delta))]);
    }
  }
  return previous.suburbanUntil;
}

/**
 * Dice qué suburbanos corren cada fecha. La fuente no trae feriados: ese día se muestra lo más parecido y queda marcado
 * como aproximado, igual que después del último día publicado.
 */
export function scheduleSuburban(data: StaticPackage, until: string): void {
  const approximate: Record<string, number[]> = {};
  for (const [date, services] of Object.entries(data.days)) {
    const day = date.slice(4);
    // El 1 de enero y el 1 de mayo casi no hay ómnibus.
    if (day === "0101" || day === "0501") continue;
    const special = isSpecialDay(date);
    const holiday = special && day !== "1224" && day !== "1231";
    const service = holiday || weekday(date) === 6 ? SUNDAY : weekday(date) === 5 ? SATURDAY : WEEKDAY;
    services.push(service);
    if (special || date > until) approximate[date] = [service];
  }
  data.approximate = approximate;
  data.suburbanUntil = until;
}

/** El Ministerio usa un servicio por tipo de día. */
function serviceOf(feed: Feed, id: string): number | undefined {
  // Un lunes, un sábado y un domingo dentro de la vigencia.
  const { start, end } = feed.validity;
  const runs = [false, false, false];
  for (let day = Date.parse(isoDate(start)); day <= Date.parse(isoDate(end)); day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10).replaceAll("-", "");
    if (!feed.calendar.runs(id, date)) continue;
    const kind = weekday(date);
    runs[kind < 5 ? 0 : kind - 4] = true;
  }
  const kinds = [WEEKDAY, SATURDAY, SUNDAY].filter((_, i) => runs[i]);
  return kinds.length === 1 ? kinds[0] : undefined;
}

const isoDate = (date: string) => `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T12:00:00Z`;

/** Solo una de cada diez pasadas trae la hora. Las demás se estiman según la distancia, redondeadas al minuto. */
export function fillTimes(times: number[], along: number[]): number[] {
  const filled = [...times];
  let from = 0;
  for (let to = 1; to < times.length; to++) {
    if (Number.isNaN(times[to]!)) continue;
    const length = along[to]! - along[from]!;
    for (let i = from + 1; i < to; i++) {
      const t = length > 0 ? (along[i]! - along[from]!) / length : (i - from) / (to - from);
      filled[i] = Math.round((times[from]! + t * (times[to]! - times[from]!)) / 60) * 60;
    }
    from = to;
  }
  return filled;
}

interface LocatedRoute {
  path: Path;
  along: number[];
  stops: { id: string; point: LngLat }[];
}

/** Parada del Ministerio -> la misma parada en el STM. El sentido evita unir las dos veredas de una avenida. */
function matchStops(builder: PackageBuilder, routes: LocatedRoute[]): Map<string, { id: string; name: string; point: LngLat }> {
  const cell = (point: LngLat, x = 0, y = 0) => `${Math.floor(point[0] * 1000) + x}/${Math.floor(point[1] * 1000) + y}`;
  const headings = (list: Iterable<LocatedRoute>) => {
    const found = new Map<string, { point: LngLat; headings: [number, number][] }>();
    for (const { path, along, stops } of list) {
      stops.forEach(({ id, point }, i) => {
        const heading = headingAt(path, along[i]!);
        const entry = found.get(id) ?? { point, headings: [] };
        if (!entry.headings.some((other) => isSameWay(other, heading, 0.95))) entry.headings.push(heading);
        found.set(id, entry);
      });
    }
    return found;
  };
  const urban = headings(builder.located());
  const names = new Map(builder.stops().map((stop) => [stop.id, stop.name]));
  const near = new Map<string, string[]>();
  for (const [id, { point }] of urban) near.set(cell(point), [...(near.get(cell(point)) ?? []), id]);

  const matches = new Map<string, { id: string; name: string; point: LngLat }>();
  for (const [id, { point, headings: ways }] of headings(routes)) {
    let least = SAME_STOP_M;
    for (const x of [-1, 0, 1]) {
      for (const y of [-1, 0, 1]) {
        for (const other of near.get(cell(point, x, y)) ?? []) {
          const candidate = urban.get(other)!;
          const meters = distanceM(point, candidate.point);
          if (meters > least || !ways.every((way) => candidate.headings.some((known) => isSameWay(known, way, 0.5)))) continue;
          least = meters;
          matches.set(id, { id: other, name: names.get(other)!, point: candidate.point });
        }
      }
    }
  }
  return matches;
}

function headingAt(path: Path, along: number): [number, number] {
  const a = path.pointAt(along - HEADING_M);
  const b = path.pointAt(along + HEADING_M);
  const x = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  const y = b[1] - a[1];
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
}

const isSameWay = (a: [number, number], b: [number, number], least: number) => a[0] * b[0] + a[1] * b[1] >= least;

const PLACES: Record<string, string> = {
  "MDEO": "Montevideo", "P DEL PLATA": "Parque del Plata", "P PLATA": "Parque del Plata", "B HORIZONTE": "Bello Horizonte", "EST ATLANTIDA": "Estacion Atlantida",
  "EST FLORESTA": "Estacion Floresta", "S VAZQUEZ": "Santiago Vazquez", "SGO VAZQUEZ": "Santiago Vazquez", "3 CRUCES": "Tres Cruces", "PINAR": "El Pinar",
  "C E M": "CEM", "SUAREZ": "Joaquin Suarez", "P PASCUAL": "Playa Pascual", "COLINAS SOLYMAR": "Colinas de Solymar", "CERRILLOS": "Los Cerrillos",
};

/** "MDEO./STA.LUCIA (Directo)" -> "Santa Lucia (directo)" */
export function destinationName(route: string): string {
  const kind = /semi[\s-]*directo/i.test(route) ? " (semidirecto)" : /(^|[^x]\s|\()directo/i.test(route) ? " (directo)" : /r[aá]pido/i.test(route) ? " (rápido)" : "";
  const end = route.replace(/\([^)]*\)?/g, "").split("/").at(-1)!.replace(/\sx\s.*$/, "").replace(/\s+/g, " ").trim();
  const km = /^(?:R|RUTA)\.?\s*(\d+)N?\s*KM?\.?\s*(\d+(?:[.,]\d+)?)|^KM\s*(\d+(?:[.,]\d+)?)\s*R\.?\s*(\d+)/i.exec(end);
  if (km) return `Ruta ${km[1] ?? km[4]} km ${String(Number((km[2] ?? km[3])!.replace(",", "."))).replace(".", ",")}${kind}`;
  const plain = end.replace(/\.\s*/g, " ").trim().toUpperCase();
  const place = PLACES[plain] ?? plain.replace(/^STA /, "Santa ").replace(/^V /, "Villa ").replace(/^TNAL (STA )?/, (_, saint) => `Terminal ${saint ? "Santa " : ""}`);
  return place + kind;
}

/** "CNO.PASSADORE y PANDO" -> "CNO PASSADORE y PANDO", como escribe el STM. En una ruta, el kilómetro exacto está solo en el nombre corto. */
function stopName(short: string, description: string): string {
  const exact = /\d+[.,]\d+/.exec(short)?.[0].replace(".", ",").replace(/,?0+$/, "");
  const text = exact ? description.replace(/(km )\d+$/i, `$1${exact}`) : description;
  return (text || short).replace(/(\p{L})\.\s*/gu, "$1 ").trim();
}
