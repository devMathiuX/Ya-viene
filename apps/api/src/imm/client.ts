import { RateLimiter, systemClock, type Clock } from "./limiter.ts";

export const API_BASE = "https://api.montevideo.gub.uy/api/transportepublico";

/** La especificación publica la primera; el manual de conexión, la segunda. */
export const TOKEN_URLS = {
  especificacion: "https://mvdapi-auth.montevideo.gub.uy/token",
  manual: "https://mvdapi-auth.montevideo.gub.uy/auth/realms/pci/protocol/openid-connect/token",
} as const;

const MAX_ATTEMPTS = 4;
const TIMEOUT_MS = 30_000;
const TOKEN_MARGIN_MS = 30_000;

/** Error de la API. Nunca incluye credenciales ni el cuerpo de la respuesta. */
export class ImmError extends Error {
  readonly status: number | undefined;
  /** Espera pedida por el servidor en `Retry-After`; 0 si no la indicó. */
  readonly retryAfterMs: number;
  constructor(message: string, status?: number, retryAfterMs = 0) {
    super(message);
    this.name = "ImmError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface Credentials {
  clientId: string;
  clientSecret: string;
}

export interface ClientOptions {
  credentials?: Credentials | undefined;
  tokenUrl?: string;
  limiter?: RateLimiter;
  clock?: Clock;
  fetch?: typeof fetch;
  random?: () => number;
  /** Para apuntar al simulador. Por defecto, la API real. */
  baseUrl?: string;
  /** Intentos por llamada. El recolector usa 1 porque espera entre rondas por su cuenta. */
  maxAttempts?: number;
}

export class ImmClient {
  readonly limiter: RateLimiter;
  tokenUrl: string;
  /** Duración informada del último token, en segundos. */
  tokenLifetimeS: number | undefined;
  readonly #credentials: Credentials | undefined;
  readonly #clock: Clock;
  readonly #fetch: typeof fetch;
  readonly #random: () => number;
  readonly #baseUrl: string;
  readonly #maxAttempts: number;
  #token: { value: string; renewAt: number } | undefined;
  #pendingToken: Promise<string> | undefined;

  constructor(options: ClientOptions = {}) {
    this.#credentials = options.credentials;
    this.#clock = options.clock ?? systemClock;
    this.limiter = options.limiter ?? new RateLimiter(10, 61_000, this.#clock);
    this.tokenUrl = options.tokenUrl ?? TOKEN_URLS.manual;
    this.#fetch = options.fetch ?? fetch;
    this.#random = options.random ?? Math.random;
    this.#baseUrl = options.baseUrl ?? API_BASE;
    this.#maxAttempts = options.maxAttempts ?? MAX_ATTEMPTS;
  }

  async getJson<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    return (await (await this.get(path, params)).json()) as T;
  }

  /** GET con token. Reintenta 429, 5xx y fallas de red con espera exponencial y variación aleatoria. */
  async get(path: string, params: Record<string, string | number> = {}): Promise<Response> {
    const url = new URL(this.#baseUrl + path);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    let renewed = false;
    return this.#withRetries(`GET ${path}`, async () => {
      let response = await this.#send(url, await this.#authHeaders());
      if (response.status === 401 && !renewed) {
        renewed = true;
        this.#token = undefined;
        response = await this.#send(url, await this.#authHeaders());
      }
      return response;
    });
  }

  /** Un solo intento y sin token: sirve para ver qué responde la API a un anónimo. */
  async getAnonymous(path: string): Promise<Response> {
    return this.#send(new URL(this.#baseUrl + path), {});
  }

  token(): Promise<string> {
    if (this.#token && this.#clock.now() < this.#token.renewAt) return Promise.resolve(this.#token.value);
    this.#pendingToken ??= this.#requestToken().finally(() => {
      this.#pendingToken = undefined;
    });
    return this.#pendingToken;
  }

  forgetToken(): void {
    this.#token = undefined;
  }

  async #authHeaders(): Promise<Record<string, string>> {
    return { authorization: `Bearer ${await this.token()}` };
  }

  async #requestToken(): Promise<string> {
    const credentials = this.#credentials;
    if (!credentials) throw new ImmError("Faltan IMM_CLIENT_ID e IMM_CLIENT_SECRET en .env");
    const response = await this.#withRetries("POST token", () =>
      this.#send(new URL(this.tokenUrl), {}, new URLSearchParams({
        grant_type: "client_credentials",
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
      })),
    );
    const data = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== "string" || typeof data.expires_in !== "number") {
      throw new ImmError("La respuesta del token no tiene el formato esperado");
    }
    this.tokenLifetimeS = data.expires_in;
    const lifetimeMs = data.expires_in * 1000;
    // Se renueva antes de vencer; si dura muy poco, a mitad de su vida.
    const renewAt = this.#clock.now() + Math.max(lifetimeMs - TOKEN_MARGIN_MS, lifetimeMs / 2);
    this.#token = { value: data.access_token, renewAt };
    return data.access_token;
  }

  async #send(url: URL, headers: Record<string, string>, body?: URLSearchParams): Promise<Response> {
    await this.limiter.acquire();
    return this.#fetch(url, {
      method: body ? "POST" : "GET",
      headers,
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  async #withRetries(label: string, attempt: () => Promise<Response>): Promise<Response> {
    for (let n = 1; ; n++) {
      let failure: ImmError;
      try {
        const response = await attempt();
        if (response.ok) return response;
        await response.body?.cancel();
        const retryAfterMs = Math.max(0, Number(response.headers.get("retry-after")) * 1000 || 0);
        failure = new ImmError(`${label}: HTTP ${response.status}`, response.status, retryAfterMs);
        if (response.status !== 429 && response.status < 500) throw failure;
      } catch (error) {
        if (error instanceof ImmError) {
          if (error.status === undefined || (error.status !== 429 && error.status < 500)) throw error;
          failure = error;
        } else {
          failure = new ImmError(`${label}: ${networkReason(error)}`);
        }
      }
      if (n >= this.#maxAttempts) throw failure;
      const ceiling = 2_000 * 2 ** (n - 1);
      await this.#clock.sleep(Math.max(failure.retryAfterMs, ceiling / 2 + (this.#random() * ceiling) / 2));
    }
  }
}

function networkReason(error: unknown): string {
  if (!(error instanceof Error)) return "falla de red";
  const code = (error.cause as { code?: string } | undefined)?.code;
  return code ?? error.name;
}

export function credentialsFromEnv(env: { IMM_CLIENT_ID?: string; IMM_CLIENT_SECRET?: string } = process.env): Credentials | undefined {
  const clientId = env.IMM_CLIENT_ID?.trim();
  const clientSecret = env.IMM_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}
