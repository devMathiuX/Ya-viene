import { createHash, createHmac, randomBytes } from "node:crypto";
import { API_BASE, credentialsFromEnv, ImmClient, TOKEN_URLS } from "../imm/client.ts";
import { RateLimiter, systemClock, type Clock } from "../imm/limiter.ts";
import { Collector, reason } from "../live/collector.ts";
import { Fleet } from "../live/fleet.ts";
import { json, notFound, Routes, type Reply } from "../routes.ts";
import { Network } from "../static/network.ts";
import { assertComplete, countTrips, parsePackage, type StaticState } from "../static/package.ts";

export interface Env {
  IMM_CLIENT_ID?: string;
  IMM_CLIENT_SECRET?: string;
  /** Archivo que publica todos los días .github/workflows/horarios.yml. */
  HORARIOS_URL: string;
  /** Ratos sin consultar a la Intendencia, como `2026-12-28T07:40-03:00/2026-12-28T10:05-03:00`, separados por coma. */
  PAUSAS?: string;
  /** Solo para probar contra el simulador. */
  IMM_API_BASE?: string;
  IMM_TOKEN_URL?: string;
}

/** Lo que se usa del estado de un Durable Object. */
export interface DurableState {
  storage: {
    kv: { get(key: string): unknown; put(key: string, value: unknown): void };
    getAlarm(): Promise<number | null>;
    setAlarm(at: number): Promise<void>;
  };
}

const REQUESTS_PER_MINUTE = 300;
const CALIBRATE_MS = 20_000;
const CHECK_STATIC_MS = 3 * 3_600_000;
const RETRY_STATIC_MS = 5 * 60_000;
const WAIT_STATIC_MS = 60_000;
/** Si la pausa es larga, la alarma igual suena cada tanto. */
const PAUSED_CHECK_MS = 5 * 60_000;
/** Cuánto más que la espera hasta la próxima alarma se mantiene el objeto en memoria. */
const AWAKE_MARGIN_MS = 25_000;

/**
 * El backend dentro de un Durable Object de Cloudflare: una única instancia en el mundo, así que un solo limitador
 * alcanza para toda la cuenta. Una alarma hace cada ronda de consultas y programa la siguiente.
 */
export class Backend {
  readonly #storage: DurableState["storage"];
  readonly #env: Env;
  readonly #clock: Clock;
  readonly #fetch: typeof fetch;
  readonly #fleet = new Fleet();
  readonly #collector: Collector | undefined;
  readonly #routes: Routes;
  readonly #salt = randomBytes(16);
  readonly #requests = new Map<string, number>();
  readonly #pauses: { from: number; to: number }[];
  #static: StaticState | undefined;
  #requestsSince = 0;
  #calibratedAt = 0;
  #staticCheckAt = 0;
  #awake: ReturnType<typeof setTimeout> | undefined;

  constructor(state: DurableState, env: Env, options: { clock?: Clock; fetch?: typeof fetch } = {}) {
    this.#storage = state.storage;
    this.#env = env;
    this.#pauses = parsePauses(env.PAUSAS);
    const clock = (this.#clock = options.clock ?? systemClock);
    // Cloudflare rechaza `fetch` si se lo llama como método de otro objeto.
    const fetcher = (this.#fetch = options.fetch ?? ((input, init) => fetch(input, init)));
    // El limitador recuerda sus llamadas aunque Cloudflare reinicie el objeto.
    const limiter = new RateLimiter(10, 61_000, clock, (this.#storage.kv.get("sent") as number[] | undefined) ?? []);
    limiter.onSend = (sent) => this.#storage.kv.put("sent", [...sent]);
    const credentials = credentialsFromEnv(env);
    const client = credentials && new ImmClient({
      credentials, clock, limiter, fetch: fetcher, maxAttempts: 1, baseUrl: env.IMM_API_BASE || API_BASE, tokenUrl: env.IMM_TOKEN_URL || TOKEN_URLS.manual,
    });
    this.#collector = client && new Collector({ client, fleet: this.#fleet, clock, log, network: () => this.#static?.network });
    this.#routes = new Routes({
      state: () => this.#static, fleet: this.#fleet, collector: this.#collector, clock, simulated: Boolean(env.IMM_API_BASE),
      paused: (now) => this.#pause(now) !== undefined,
    });
    const saved = this.#storage.kv.get("static") as Uint8Array<ArrayBuffer> | undefined;
    if (saved) {
      try {
        this.#use(saved);
      } catch (error) {
        log(`No se pudo leer el horario guardado: ${reason(error)}`);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if ((await this.#storage.getAlarm()) === null) await this.#storage.setAlarm(this.#clock.now());
    const { status, headers, body } = this.#answer(new URL(request.url).pathname, request.headers.get("cf-connecting-ip") ?? "");
    // `manual`: el paquete de horarios ya viene comprimido.
    return new Response(body, { status, headers, ...(headers["content-encoding"] ? { encodeBody: "manual" } : {}) });
  }

  async alarm(): Promise<void> {
    let wait = RETRY_STATIC_MS;
    try {
      await this.#refreshStatic();
      const now = this.#clock.now();
      const pause = this.#pause(now);
      if (pause) {
        wait = Math.min(pause.to - now, PAUSED_CHECK_MS);
        return;
      }
      if (this.#collector) wait = this.#static ? await this.#collector.poll() : WAIT_STATIC_MS;
      if (this.#collector && this.#clock.now() - this.#calibratedAt >= CALIBRATE_MS) {
        this.#calibratedAt = this.#clock.now();
        const before = this.#clock.now();
        await this.#collector.calibrate();
        wait = Math.max(0, wait - (this.#clock.now() - before));
      }
    } catch (error) {
      log(`Error inesperado: ${reason(error)}`);
    } finally {
      await this.#storage.setAlarm(this.#clock.now() + Math.max(1_000, wait));
      // Con un temporizador pendiente, Cloudflare no borra de la memoria las posiciones entre una alarma y la otra.
      clearTimeout(this.#awake);
      this.#awake = setTimeout(() => {}, wait + AWAKE_MARGIN_MS);
      (this.#awake as { unref?: () => void }).unref?.();
    }
  }

  #pause(now: number) {
    return this.#pauses.find(({ from, to }) => now >= from && now < to);
  }

  #answer(path: string, ip: string): Reply {
    if (path === "/health") return this.#routes.health();
    if (!this.#allow(ip)) return json(429, { error: "Demasiados pedidos. Probá en un minuto." }, { "retry-after": "60" });
    const parts = path.split("/").slice(1).map(decode);
    if (parts.length === 4 && parts[1] === "stops" && parts[3] === "arrivals") return this.#routes.arrivals(parts[2]!);
    if (parts.length === 4 && parts[1] === "lines" && parts[3] === "vehicles") return this.#routes.vehicles(parts[2]!);
    if (parts.length === 3 && parts[1] === "static") return parts[2] === "version" ? this.#routes.staticVersion() : this.#routes.staticFile(parts[2]!);
    return notFound();
  }

  /** Cuenta por minuto con un resumen de la IP, con clave al azar y en memoria. No se guarda la IP. */
  #allow(ip: string): boolean {
    const now = this.#clock.now();
    if (now - this.#requestsSince >= 60_000) {
      this.#requests.clear();
      this.#requestsSince = now;
    }
    const key = createHmac("sha256", this.#salt).update(ip).digest("base64");
    const count = (this.#requests.get(key) ?? 0) + 1;
    this.#requests.set(key, count);
    return count <= REQUESTS_PER_MINUTE;
  }

  async #refreshStatic(): Promise<void> {
    if (this.#clock.now() < this.#staticCheckAt) return;
    try {
      const response = await this.#fetch(this.#env.HORARIOS_URL, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const gzip = new Uint8Array(await response.arrayBuffer());
      if (versionOf(gzip) !== this.#static?.version) {
        const next = parsePackage(gzip);
        assertComplete(next, this.#static && countTrips(this.#static.network.data));
        this.#storage.kv.put("static", gzip);
        this.#use(gzip, next);
        log(`Horarios ${this.#static!.version}: ${countTrips(next)} viajes`);
      }
      this.#staticCheckAt = this.#clock.now() + CHECK_STATIC_MS;
    } catch (error) {
      this.#staticCheckAt = this.#clock.now() + RETRY_STATIC_MS;
      log(`No se pudieron renovar los horarios: ${reason(error)}`);
    }
  }

  #use(gzip: Uint8Array<ArrayBuffer>, data = parsePackage(gzip)): void {
    this.#static = { version: versionOf(gzip), gzip, network: new Network(data) };
    this.#fleet.clear();
    this.#routes.clearCache();
  }
}

function parsePauses(text = ""): { from: number; to: number }[] {
  return text.split(",").filter((item) => item.trim()).map((item) => {
    const [from = NaN, to = NaN] = item.split("/").map((date) => Date.parse(date.trim()));
    if (!(from < to)) throw new Error(`PAUSAS tiene un rango que no se entiende: ${item}`);
    return { from, to };
  });
}

function versionOf(gzip: Uint8Array): string {
  return createHash("sha256").update(gzip).digest("hex").slice(0, 12);
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function log(message: string): void {
  console.log(message);
}
