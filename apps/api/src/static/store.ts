import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { gunzipSync } from "node:zlib";
import { DAY_MS, dayStart, localDate, type StaticPackage } from "@ya-viene/shared";
import type { LngLat } from "../arrivals/path.ts";
import type { ImmClient } from "../imm/client.ts";
import type { Clock } from "../imm/limiter.ts";
import type { BusStop } from "../imm/types.ts";
import { reason } from "../live/collector.ts";
import { Network } from "./network.ts";

export interface BuildRequest {
  now: number;
  /** Con un GTFS se usa ese archivo; sin él, los datos abiertos. */
  gtfs: Uint8Array | undefined;
  /** Paradas de la API que faltan en la capa abierta. */
  extraStops: { id: string; name: string; point: LngLat }[];
}

export interface BuiltPackage {
  version: string;
  warnings: string[];
  gzip: Uint8Array;
}

export interface StaticState {
  version: string;
  gzip: Buffer;
  network: Network;
}

export interface StoreOptions {
  dataDir: string;
  clock: Clock;
  log: (message: string) => void;
  /** Sin credenciales no hay cliente, y todo sale de los datos abiertos. */
  client?: ImmClient | undefined;
  /** Se llama después de cada cambio de horarios. */
  onChange?: () => void;
  build?: (request: BuildRequest) => Promise<BuiltPackage>;
}

const REFRESH_AT_MS = 4.5 * 3_600_000;
/** Si los datos abiertos fallan durante este tiempo, se recurre al GTFS de la API. */
const STALE_MS = 3 * DAY_MS;

/** Paradas, recorridos y horarios vigentes. Se renuevan una vez por día y se guardan en disco. */
export class StaticStore {
  state: StaticState | undefined;
  readonly #o: StoreOptions;
  #stopped = false;

  constructor(options: StoreOptions) {
    this.#o = options;
  }

  /** Carga lo guardado y deja andando la renovación diaria. */
  start(): void {
    this.load();
    void this.#loop();
  }

  stop(): void {
    this.#stopped = true;
  }

  load(): void {
    try {
      const { version } = JSON.parse(readFileSync(join(this.#o.dataDir, "static.version.json"), "utf8")) as { version: string };
      this.#apply(version, readFileSync(join(this.#o.dataDir, "static.json.gz")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.#o.log(`No se pudo leer el horario guardado: ${reason(error)}`);
    }
  }

  async refresh(): Promise<void> {
    const build = this.#o.build ?? runWorker;
    const now = this.#o.clock.now();
    let built: BuiltPackage;
    try {
      built = await build({ now, gtfs: undefined, extraStops: await this.#apiStops() });
    } catch (error) {
      const age = this.state ? now - this.state.network.data.generatedAt : Infinity;
      if (!this.#o.client || age < STALE_MS) throw error;
      this.#o.log(`Datos abiertos no disponibles (${reason(error)}): se usa el GTFS de la API`);
      const zip = await (await this.#o.client.get("/buses/gtfs/static/latest/google_transit.zip")).arrayBuffer();
      built = await build({ now, gtfs: new Uint8Array(zip), extraStops: [] });
    }
    const before = this.state && countTrips(this.state.network.data);
    const gzip = Buffer.from(built.gzip);
    const next = parse(gzip);
    // Una descarga incompleta no puede reemplazar un horario bueno.
    if (countTrips(next) < (before ?? 1) * 0.65) throw new Error("El horario nuevo tiene muchos menos viajes que el anterior: se descarta");
    mkdirSync(this.#o.dataDir, { recursive: true });
    writeAtomic(join(this.#o.dataDir, "static.json.gz"), gzip);
    writeAtomic(join(this.#o.dataDir, "static.version.json"), JSON.stringify({ version: built.version }));
    this.#apply(built.version, gzip, next);
    this.#o.log(`Horarios ${built.version} (${next.source}): ${next.variants.length} recorridos, ${countTrips(next)} viajes. ${built.warnings.join(", ")}`);
  }

  #apply(version: string, gzip: Buffer, data = parse(gzip)): void {
    this.state = { version, gzip, network: new Network(data) };
    this.#o.onChange?.();
  }

  async #apiStops(): Promise<BuildRequest["extraStops"]> {
    if (!this.#o.client) return [];
    try {
      const stops = await this.#o.client.getJson<BusStop[]>("/buses/busstops");
      return stops.map((stop) => ({ id: String(stop.busstopId), name: [stop.street1, stop.street2].filter(Boolean).join(" y "), point: stop.location.coordinates }));
    } catch (error) {
      this.#o.log(`Paradas de la API no disponibles: ${reason(error)}`);
      return [];
    }
  }

  async #loop(): Promise<void> {
    const { clock, log } = this.#o;
    const age = this.state ? clock.now() - this.state.network.data.generatedAt : Infinity;
    if (age <= DAY_MS) await clock.sleep(untilNextRefresh(clock.now()));
    for (let failures = 0; !this.#stopped; ) {
      try {
        await this.refresh();
        failures = 0;
      } catch (error) {
        failures++;
        log(`No se pudieron renovar los horarios: ${reason(error)}`);
      }
      const retry = Math.min(3_600_000, 60_000 * 2 ** failures) * (0.5 + Math.random() / 2);
      await clock.sleep(failures > 0 ? retry : untilNextRefresh(clock.now()));
    }
  }
}

/** De madrugada, con variación para no caer siempre en el mismo segundo. */
function untilNextRefresh(now: number): number {
  const today = dayStart(localDate(now)) + REFRESH_AT_MS;
  return (today > now ? today : today + DAY_MS) - now + Math.random() * 20 * 60_000;
}

function parse(gzip: Buffer): StaticPackage {
  const data = JSON.parse(gunzipSync(gzip).toString("utf8")) as StaticPackage;
  if (data.format !== 1) throw new Error("Formato de horario desconocido");
  return data;
}

function countTrips(data: StaticPackage): number {
  return data.variants.reduce((sum, variant) => sum + variant.trips.length / 4, 0);
}

function writeAtomic(path: string, content: Buffer | string): void {
  writeFileSync(`${path}.tmp`, content);
  renameSync(`${path}.tmp`, path);
}

function runWorker(request: BuildRequest): Promise<BuiltPackage> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./build-worker.ts", import.meta.url), { workerData: request });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`El armado de horarios terminó con código ${code}`)));
  });
}
