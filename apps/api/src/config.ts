import { API_BASE, credentialsFromEnv, TOKEN_URLS, type Credentials } from "./imm/client.ts";

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  credentials: Credentials | undefined;
  apiBase: string;
  tokenUrl: string;
  /** Pedidos por minuto y por IP. Generoso, porque los celulares de un operador comparten IP. */
  requestsPerMinute: number;
  /** IP o redes (separadas por coma) de los proxies propios. Vacío: se ignora `X-Forwarded-For`. */
  trustProxy: string;
  /** Cabecera con la IP de la persona, para alojamientos donde siempre la escribe su propio proxy. Vacío: no se usa. */
  clientIpHeader: string;
}

export function configFromEnv(env = process.env): Config {
  return {
    port: integer(env, "PORT", 8080),
    host: env.HOST || "0.0.0.0",
    dataDir: env.DATA_DIR || "datos",
    credentials: credentialsFromEnv(env),
    apiBase: env.IMM_API_BASE || API_BASE,
    tokenUrl: env.IMM_TOKEN_URL || TOKEN_URLS.manual,
    requestsPerMinute: integer(env, "REQUESTS_PER_MINUTE", 300),
    trustProxy: env.TRUST_PROXY || "",
    clientIpHeader: (env.CLIENT_IP_HEADER || "").toLowerCase(),
  };
}

function integer(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} tiene que ser un número entero`);
  return Number(raw);
}
