import { DAY_MS, dayStart, localDate, TRIP_FIELDS, type StaticPackage } from "@ya-viene/shared";
import { distanceM, type Point } from "./geo.ts";

/** Metros por segundo, unos 4,3 km/h: a paso tranquilo. */
const WALK_SPEED = 1.2;
/** Las calles no van en línea recta. */
const DETOUR = 1.3;
const MAX_WALK_M = 900;
/** Si no hay paradas a esa distancia, se busca hasta acá. */
const MAX_FAR_WALK_M = 2_000;
const MAX_TRANSFER_M = 350;
/** Caminando se llega siempre: se ofrece si no es tanto. */
const MAX_WALK_ONLY_M = 2_500;
/** Hasta acá, ir caminando es mejor que esperar un ómnibus que llega parecido. */
const SHORT_WALK_M = 1_000;
/** Margen para no perder un ómnibus que pasa un poco antes. */
const BOARD_MARGIN_MS = 60_000;
/** Los horarios son aproximados: un transbordo justo se pierde. */
const TRANSFER_MARGIN_MS = 3 * 60_000;
export const MAX_RIDES = 3;
/** Cuánto se busca hacia adelante. */
const HORIZON_MS = 4 * 3_600_000;
/** Ningún viaje dura más. */
const LONGEST_TRIP_MS = 4 * 3_600_000;
const MAX_DEPARTURES = 5;
const MAX_JOURNEYS = 6;
/** Lo que tiene que ahorrar un transbordo más para que valga la pena. */
const RIDE_COST_MS = 6 * 60_000;

/** Lo que cambia entre un viaje y otro, resuelto afuera para que las pruebas y la app usen la misma regla que el servidor. */
export type TripRuns = (date: string, service: number, start: number) => boolean;

export interface PlannerVariant {
  id: string;
  line: string;
  destination: string;
  stops: number[];
  trips: number[];
}

export interface PlannerData {
  stops: StaticPackage["stops"];
  variants: PlannerVariant[];
  profiles: number[][];
}

export interface WalkLeg {
  kind: "walk";
  meters: number;
  leaveAt: number;
  arriveAt: number;
  /** Índice de la parada; `undefined` en el origen y en el destino. */
  from: number | undefined;
  to: number | undefined;
}

export interface RideLeg {
  kind: "ride";
  variant: number;
  /** Posición en el recorrido donde se sube y donde se baja. */
  board: number;
  alight: number;
  from: number;
  to: number;
  boardAt: number;
  alightAt: number;
  /** Otras líneas que sirven para el mismo tramo. */
  also: string[];
}

export type Leg = WalkLeg | RideLeg;

export interface Journey {
  legs: Leg[];
  /** Cuándo hay que salir. */
  leaveAt: number;
  arriveAt: number;
  rides: number;
  walkMeters: number;
}

interface Call { variant: number; position: number }
/** Viajes de una variante que corren en el rato buscado, por hora de salida. */
interface Running { start: number; first: number; seconds: number[] }

interface Ride { kind: "ride"; variant: number; trip: Running; board: number; alight: number }

interface Reached {
  at: number;
  /** Cómo se llegó. Lo caminado para combinar recuerda el ómnibus del que se bajó. */
  by: { kind: "access"; meters: number } | { kind: "walk"; from: number; meters: number; ride: Ride } | Ride;
}

/** Índices que no dependen de la hora: se arman una vez. */
export interface Network extends PlannerData {
  calls: Call[][];
  /** Paradas a las que se puede ir caminando para combinar. */
  nearby: { stop: number; meters: number }[][];
  /** Segundos desde la salida hasta cada parada de cada perfil. */
  cumulative: (number[] | undefined)[];
}

export function buildNetwork(data: PlannerData): Network {
  const calls: Call[][] = data.stops.map(() => []);
  data.variants.forEach(({ stops }, variant) => stops.forEach((stop, position) => calls[stop]!.push({ variant, position })));
  return { ...data, calls, nearby: neighbors(data.stops), cumulative: [] };
}

/** Paradas cercanas entre sí. La grilla evita comparar todas con todas. */
function neighbors(stops: PlannerData["stops"]): Network["nearby"] {
  const size = 0.004;
  const cells = new Map<string, number[]>();
  const cellOf = ({ lng, lat }: Point) => [Math.floor(lng / size), Math.floor(lat / size)] as const;
  stops.forEach((stop, i) => {
    const key = cellOf(stop).join();
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  });
  const reach = MAX_TRANSFER_M / DETOUR;
  return stops.map((stop, i) => {
    const [x, y] = cellOf(stop);
    const found: { stop: number; meters: number }[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const other of cells.get(`${x + dx},${y + dy}`) ?? []) {
      if (other === i) continue;
      const straight = distanceM(stop, stops[other]!);
      if (straight <= reach) found.push({ stop: other, meters: straight * DETOUR });
    }
    return found;
  });
}

const walkMs = (meters: number) => Math.round(meters / WALK_SPEED) * 1000;

function walkable(stops: PlannerData["stops"], point: Point): { stop: number; meters: number }[] {
  const all = stops.map((stop, i) => ({ stop: i, meters: distanceM(point, stop) * DETOUR })).filter(({ meters }) => meters <= MAX_FAR_WALK_M);
  const near = all.filter(({ meters }) => meters <= MAX_WALK_M);
  // Lejos de todo sirven las primeras que haya, y no todas las de la zona.
  return near.length > 0 ? near : all.sort((a, b) => a.meters - b.meters).slice(0, 12);
}

/**
 * Formas de llegar saliendo desde `departAt`, de la que llega antes a la que llega después. Es el algoritmo RAPTOR:
 * cada vuelta agrega un ómnibus, y de cada parada guarda la hora más temprana a la que se llega.
 */
export function plan(network: Network, from: Point, to: Point, departAt: number, runs: TripRuns): Journey[] {
  const search = new Search(network, from, to, departAt, runs);
  const found: Journey[] = [];
  let at = departAt;
  for (let i = 0; i < MAX_DEPARTURES; i++) {
    const journeys = search.from(at);
    if (journeys.length === 0) break;
    found.push(...journeys);
    // La próxima búsqueda empieza cuando ya se perdió el primer ómnibus de la que salía antes.
    const next = Math.min(...journeys.map(({ leaveAt }) => leaveAt)) + 60_000;
    if (next > departAt + HORIZON_MS / 2) break;
    at = Math.max(at + 60_000, next);
  }
  const direct = distanceM(from, to) * DETOUR;
  if (direct <= MAX_WALK_ONLY_M) {
    const arriveAt = departAt + walkMs(direct);
    found.push({ legs: [{ kind: "walk", meters: direct, leaveAt: departAt, arriveAt, from: undefined, to: undefined }], leaveAt: departAt, arriveAt, rides: 0, walkMeters: direct });
  }
  const lineOf = (leg: RideLeg) => network.variants[leg.variant]!.line;
  const key = ({ legs }: Journey) => legs.flatMap((leg) => (leg.kind === "ride" ? [lineOf(leg)] : [])).join("/");
  const options: Journey[] = [];
  for (const journey of choose(found, key)) {
    const legs = journey.legs.map((leg) => (leg.kind === "ride" ? { ...leg, also: search.alsoFor(leg) } : leg));
    // Otra línea por el mismo tramo ya figura al lado de la primera: no es otra opción.
    const repeated = options.some((other) => other.rides === journey.rides && other.rides > 0 && other.legs.filter((leg) => leg.kind === "ride").every((leg, i) => {
      const own = legs.filter((each) => each.kind === "ride")[i]!;
      return leg.from === own.from && leg.to === own.to && (lineOf(leg) === lineOf(own) || leg.also.includes(lineOf(own)));
    }));
    if (!repeated) options.push({ ...journey, legs });
  }
  return options.slice(0, MAX_JOURNEYS);
}

class Search {
  readonly #net: Network;
  readonly #access: { stop: number; meters: number }[];
  readonly #egress = new Map<number, number>();
  readonly #days: { date: string; start: number }[] = [];
  readonly #running = new Map<number, Running[]>();
  readonly #from: number;
  readonly #until: number;
  readonly #runs: TripRuns;

  constructor(net: Network, from: Point, to: Point, departAt: number, runs: TripRuns) {
    this.#net = net;
    this.#runs = runs;
    this.#access = walkable(net.stops, from);
    for (const { stop, meters } of walkable(net.stops, to)) this.#egress.set(stop, meters);
    this.#from = departAt;
    this.#until = departAt + HORIZON_MS;
    for (let day = dayStart(localDate(departAt)) - DAY_MS; day <= this.#until; day += DAY_MS) this.#days.push({ date: localDate(day), start: day });
  }

  /** Una opción por cantidad de ómnibus, si con más se llega antes. */
  from(departAt: number): Journey[] {
    const { stops, calls, variants, nearby } = this.#net;
    const best = new Float64Array(stops.length).fill(Infinity);
    const rounds: Map<number, Reached>[] = [new Map()];
    for (const { stop, meters } of this.#access) {
      const at = departAt + walkMs(meters);
      best[stop] = at;
      rounds[0]!.set(stop, { at, by: { kind: "access", meters } });
    }
    let bound = this.#until;
    const found: Journey[] = [];
    for (let round = 1; round <= MAX_RIDES; round++) {
      const previous = rounds[round - 1]!;
      const reached = new Map<number, Reached>();
      /** Recorridos que pasan por una parada a la que se llegó mejor, desde la primera de ellas. */
      const queue = new Map<number, number>();
      for (const stop of previous.keys()) for (const { variant, position } of calls[stop]!) {
        const known = queue.get(variant);
        if (known === undefined || position < known) queue.set(variant, position);
      }
      const margin = round === 1 ? BOARD_MARGIN_MS : TRANSFER_MARGIN_MS;
      for (const [variant, start] of queue) {
        const route = variants[variant]!.stops;
        let trip: Running | undefined;
        let board = -1;
        for (let position = start; position < route.length; position++) {
          const stop = route[position]!;
          if (trip) {
            const at = timeAt(trip, position);
            if (at !== undefined && at < best[stop]! && at < bound) {
              best[stop] = at;
              reached.set(stop, { at, by: { kind: "ride", variant, trip, board, alight: position } });
            }
          }
          const here = previous.get(stop);
          // En la última parada nadie sube.
          if (!here || position === route.length - 1) continue;
          const ready = here.at + margin;
          const now = trip && timeAt(trip, position);
          if (now !== undefined && now < ready) continue;
          const next = this.#next(variant, position, ready);
          if (next && (now === undefined || timeAt(next, position)! < now)) {
            trip = next;
            board = position;
          }
        }
      }
      let end: { stop: number; at: number; meters: number } | undefined;
      for (const [stop, { at }] of reached) {
        const meters = this.#egress.get(stop);
        if (meters === undefined) continue;
        const arriveAt = at + walkMs(meters);
        if (arriveAt < bound) {
          bound = arriveAt;
          end = { stop, at: arriveAt, meters };
        }
      }
      rounds.push(reached);
      if (end) found.push(this.#journey(rounds, round, end));
      // Desde donde deja el ómnibus se puede caminar hasta otra parada.
      for (const [stop, { at, by }] of [...reached]) {
        if (by.kind !== "ride") continue;
        for (const { stop: other, meters } of nearby[stop]!) {
          const arriveAt = at + walkMs(meters);
          if (arriveAt >= best[other]! || arriveAt >= bound) continue;
          best[other] = arriveAt;
          reached.set(other, { at: arriveAt, by: { kind: "walk", from: stop, meters, ride: by } });
        }
      }
      if (reached.size === 0) break;
    }
    return found;
  }

  /** Líneas que hacen el mismo tramo y dejan a una hora parecida. */
  alsoFor(leg: RideLeg): string[] {
    const { calls, variants } = this.#net;
    const own = variants[leg.variant]!.line;
    const lines = new Set<string>();
    for (const { variant, position } of calls[leg.from]!) {
      const { line, stops } = variants[variant]!;
      if (line === own || lines.has(line)) continue;
      const alight = stops.indexOf(leg.to, position + 1);
      if (alight < 0) continue;
      const trip = this.#next(variant, position, leg.boardAt - 60_000);
      const at = trip && timeAt(trip, alight);
      if (at !== undefined && at <= leg.alightAt + 5 * 60_000) lines.add(line);
    }
    return [...lines];
  }

  #trips(variant: number): Running[] {
    const known = this.#running.get(variant);
    if (known) return known;
    const { variants, profiles, cumulative } = this.#net;
    const { trips } = variants[variant]!;
    const found: Running[] = [];
    for (const { date, start: day } of this.#days) {
      for (let i = 0; i < trips.length; i += TRIP_FIELDS) {
        const start = day + trips[i + 1]! * 1000;
        if (start < this.#from - LONGEST_TRIP_MS || start > this.#until || !this.#runs(date, trips[i]!, trips[i + 1]!)) continue;
        const profile = trips[i + 3]!;
        let seconds = cumulative[profile];
        if (!seconds) {
          let total = 0;
          cumulative[profile] = seconds = [0, ...profiles[profile]!.map((delta) => (total += delta))];
        }
        found.push({ start, first: trips[i + 2]!, seconds });
      }
    }
    this.#running.set(variant, found.sort((a, b) => a.start - b.start));
    return found;
  }

  /** El viaje que pasa antes por esa posición, a partir de `ready`. Uno que sale después puede pasar antes. */
  #next(variant: number, position: number, ready: number): Running | undefined {
    let best: Running | undefined;
    let least = Infinity;
    for (const trip of this.#trips(variant)) {
      // Los que siguen salen todavía después.
      if (trip.start >= least) break;
      const at = timeAt(trip, position);
      if (at !== undefined && at >= ready && at < least) [best, least] = [trip, at];
    }
    return best;
  }

  /** El último viaje que sirve para llegar a tiempo: así se espera menos en la calle. */
  #latest(variant: number, board: number, alight: number, ready: number, deadline: number): Running | undefined {
    let best: Running | undefined;
    let latest = -Infinity;
    for (const trip of this.#trips(variant)) {
      const [on, off] = [timeAt(trip, board), timeAt(trip, alight)];
      if (on !== undefined && off !== undefined && on >= ready && off <= deadline && on > latest) [best, latest] = [trip, on];
    }
    return best;
  }

  #journey(rounds: Map<number, Reached>[], round: number, end: { stop: number; at: number; meters: number }): Journey {
    const { variants } = this.#net;
    const legs: Leg[] = [{ kind: "walk", meters: end.meters, leaveAt: end.at - walkMs(end.meters), arriveAt: end.at, from: end.stop, to: undefined }];
    let stop = end.stop;
    let deadline = Infinity;
    for (let r = round; r > 0; r--) {
      let { by } = rounds[r]!.get(stop)!;
      let walk = 0;
      if (by.kind === "walk") {
        walk = by.meters;
        legs.unshift({ kind: "walk", meters: walk, leaveAt: 0, arriveAt: 0, from: by.from, to: stop });
        stop = by.from;
        by = by.ride;
      }
      if (by.kind !== "ride") throw new Error("Trayecto cortado");
      const { variant, board, alight } = by;
      let { trip } = by;
      const from = variants[variant]!.stops[board]!;
      if (r < round) {
        const ready = rounds[r - 1]!.get(from)!.at + (r === 1 ? BOARD_MARGIN_MS : TRANSFER_MARGIN_MS);
        trip = this.#latest(variant, board, alight, ready, deadline - TRANSFER_MARGIN_MS - walkMs(walk)) ?? trip;
      }
      const boardAt = timeAt(trip, board)!;
      const alightAt = timeAt(trip, alight)!;
      const after = legs[0]!;
      if (after.kind === "walk" && after.to !== undefined) Object.assign(after, { leaveAt: alightAt, arriveAt: alightAt + walkMs(after.meters) });
      legs.unshift({ kind: "ride", variant, board, alight, from, to: stop, boardAt, alightAt, also: [] });
      deadline = boardAt;
      stop = from;
    }
    const access = rounds[0]!.get(stop)!;
    const meters = access.by.kind === "access" ? access.by.meters : 0;
    const leaveAt = deadline - BOARD_MARGIN_MS - walkMs(meters);
    legs.unshift({ kind: "walk", meters, leaveAt, arriveAt: leaveAt + walkMs(meters), from: undefined, to: stop });
    return { legs, leaveAt, arriveAt: end.at, rides: round, walkMeters: legs.reduce((sum, leg) => sum + (leg.kind === "walk" ? leg.meters : 0), 0) };
  }
}

function timeAt({ start, first, seconds }: Running, position: number): number | undefined {
  const elapsed = seconds[position - first];
  return elapsed === undefined ? undefined : start + elapsed * 1000;
}

/** Saca las que otra mejora en todo, y deja la primera de cada combinación de líneas. */
function choose(found: Journey[], keyOf: (journey: Journey) => string): Journey[] {
  const lasts = (journey: Journey) => journey.arriveAt - journey.leaveAt;
  const better = (a: Journey, b: Journey) => {
    // Caminar bastante no reemplaza a un ómnibus: no todos pueden, ni con cualquier clima.
    if (a.rides === 0 && b.rides > 0 && a.walkMeters > SHORT_WALK_M) return false;
    const cost = (journey: Journey) => journey.arriveAt + journey.rides * RIDE_COST_MS + walkMs(journey.walkMeters) / 2;
    return a.arriveAt <= b.arriveAt && a.rides <= b.rides && a.walkMeters <= b.walkMeters + 100 && a.leaveAt >= b.leaveAt
      // Un transbordo más tiene que ahorrar tiempo.
      || (a.rides < b.rides && a.arriveAt - b.arriveAt < RIDE_COST_MS * (b.rides - a.rides) && lasts(a) - lasts(b) < RIDE_COST_MS * (b.rides - a.rides))
      || cost(b) - cost(a) > 45 * 60_000;
  };
  const seen = new Set<string>();
  const unique = found.sort((a, b) => a.arriveAt - b.arriveAt || a.rides - b.rides).filter((journey) => {
    const key = keyOf(journey);
    return !seen.has(key) && seen.add(key);
  });
  return unique.filter((journey) => !unique.some((other) => other !== journey && better(other, journey) && !better(journey, other)));
}

export type Badge = "fastest" | "fewest" | "walk";

/** Qué tiene de bueno cada opción. Si una sola gana en todo, lleva las dos etiquetas. */
export function badgesOf(journeys: Journey[]): Badge[][] {
  const rides = journeys.filter((journey) => journey.rides > 0);
  const lead = (value: (journey: Journey) => number) => rides.reduce<Journey | undefined>((a, b) => (a && value(a) <= value(b) ? a : b), undefined);
  const fastest = lead(({ arriveAt }) => arriveAt);
  const fewest = lead((journey) => journey.rides * 1e14 + journey.arriveAt);
  const least = lead(({ walkMeters }) => walkMeters);
  const others = new Set(rides.map((journey) => journey.rides)).size > 1;
  return journeys.map((journey) => [
    ...(journey === fastest ? ["fastest" as const] : []),
    ...(journey === fewest && others ? ["fewest" as const] : []),
    ...(journey === least && rides.length > 1 && rides.some((other) => other.walkMeters > journey.walkMeters + 150) ? ["walk" as const] : []),
  ]);
}
