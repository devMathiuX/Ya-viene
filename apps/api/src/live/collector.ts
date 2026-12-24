import type { RateLimiter, Clock } from "../imm/limiter.ts";
import { ImmError, type ImmClient } from "../imm/client.ts";
import { busKey, type UpcomingBus, type Vehicle } from "../imm/types.ts";
import type { Network } from "../static/network.ts";
import { busEta, type Fleet, type Tracked } from "./fleet.ts";

const POLL_MS = 15_000;
const CALIBRATE_MS = 20_000;
const MAX_BACKOFF_MS = 5 * 60_000;
/** La calibración cede su lugar si el minuto ya lleva este consumo: 3 llamadas quedan de reserva. */
const CALIBRATION_CEILING = 7;
const SAMPLES_KEPT = 500;

/** Espera exponencial con variación aleatoria: entre la mitad y el total de 30 s, 60 s, 120 s... hasta 5 min. */
export function backoffMs(failures: number, retryAfterMs: number, random: () => number): number {
  const ceiling = Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures);
  return Math.max(retryAfterMs, ceiling / 2 + (random() * ceiling) / 2);
}

export interface CollectorOptions {
  client: ImmClient;
  fleet: Fleet;
  network: () => Network | undefined;
  clock: Clock;
  log: (message: string) => void;
  random?: () => number;
}

/** Único proceso que consulta la API. Su consumo no depende de cuántos usuarios haya. */
export class Collector {
  failures = 0;
  /** Diferencia en segundos entre el anuncio de la Intendencia y el nuestro. No es el error contra el paso real. */
  readonly samples: number[] = [];
  readonly limiter: RateLimiter;
  readonly #o: CollectorOptions;
  readonly #random: () => number;
  #stopped = false;

  constructor(options: CollectorOptions) {
    this.#o = options;
    this.#random = options.random ?? Math.random;
    this.limiter = options.client.limiter;
  }

  start(): void {
    void this.#loop(() => this.poll());
    void this.#loop(() => this.calibrate(), CALIBRATE_MS);
  }

  stop(): void {
    this.#stopped = true;
  }

  /** Una consulta de posiciones. Devuelve cuánto esperar hasta la próxima. */
  async poll(): Promise<number> {
    const { client, fleet, clock, log } = this.#o;
    const network = this.#o.network();
    if (!network) return 1_000;
    const started = clock.now();
    try {
      const vehicles = await client.getJson<Vehicle[]>("/buses", { subsystem: 1 });
      if (!Array.isArray(vehicles)) throw new ImmError("GET /buses: la respuesta no es una lista");
      // El paquete pudo cambiar durante la consulta: se usa el vigente.
      fleet.update(this.#o.network() ?? network, vehicles, clock.now());
      if (this.failures > 0) log(`Posiciones recuperadas tras ${this.failures} fallas`);
      this.failures = 0;
      return Math.max(0, started + POLL_MS - clock.now());
    } catch (error) {
      this.failures++;
      const wait = backoffMs(this.failures, error instanceof ImmError ? error.retryAfterMs : 0, this.#random);
      log(`${reason(error)}. Reintento en ${Math.round(wait / 1000)} s`);
      return wait;
    }
  }

  /** Compara un arribo propio con el anuncio de la Intendencia. */
  async calibrate(): Promise<number> {
    const { client, fleet, clock, log } = this.#o;
    const network = this.#o.network();
    if (!network || this.failures > 0 || this.limiter.used() >= CALIBRATION_CEILING) return CALIBRATE_MS;
    const target = this.#pick(network, fleet.active(clock.now()));
    if (!target) return CALIBRATE_MS;
    try {
      const announced = await client.getJson<UpcomingBus[]>(`/buses/busstops/${target.stopId}/upcomingbuses`, { lines: target.bus.line, amountperline: 3 });
      const match = Array.isArray(announced) ? announced.find((item) => busKey(item.busId) === target.bus.id) : undefined;
      const own = busEta(target.bus, target.along, clock.now());
      // `eta: 0` lejos de la parada significa que la API no tiene estimación.
      if (!match || own === undefined || (match.eta <= 0 && match.distance > 500)) return CALIBRATE_MS;
      this.samples.push(match.eta - own);
      if (this.samples.length > SAMPLES_KEPT) this.samples.shift();
    } catch (error) {
      // Una falla acá también frena la calibración hasta que las posiciones vuelvan a responder bien.
      if (error instanceof ImmError && (error.status === 429 || (error.status ?? 500) >= 500)) this.failures++;
      log(`Calibración: ${reason(error)}`);
    }
    return CALIBRATE_MS;
  }

  /** Un ómnibus al azar y una parada a la que le faltan entre 1 y 10 minutos. */
  #pick(network: Network, buses: Tracked[]): { bus: Tracked; stopId: string; along: number } | undefined {
    const now = this.#o.clock.now();
    for (let attempt = 0; attempt < 10 && buses.length > 0; attempt++) {
      const bus = buses[Math.floor(this.#random() * buses.length)]!;
      const track = network.track(bus.variantId);
      const variant = network.variants.get(bus.variantId);
      if (!track || !variant) continue;
      const ahead = track.along.flatMap((along, i) => {
        const eta = busEta(bus, along, now);
        return eta !== undefined && eta >= 60 && eta <= 600 ? [i] : [];
      });
      if (ahead.length === 0) continue;
      const i = ahead[Math.floor(this.#random() * ahead.length)]!;
      return { bus, stopId: network.data.stops[variant.stops[i]!]!.id, along: track.along[i]! };
    }
    return undefined;
  }

  async #loop(round: () => Promise<number>, initialMs = 0): Promise<void> {
    await this.#o.clock.sleep(initialMs);
    while (!this.#stopped) {
      let wait = CALIBRATE_MS;
      try {
        wait = await round();
      } catch (error) {
        this.#o.log(`Error inesperado del recolector: ${reason(error)}`);
      }
      await this.#o.clock.sleep(wait);
    }
  }
}

/** Solo mensajes propios: nunca URL, cabeceras ni cuerpos. */
export function reason(error: unknown): string {
  return error instanceof Error ? error.message : "error desconocido";
}
