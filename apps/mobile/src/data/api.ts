import type { LineVehicles, StaticVersion, StopArrivals } from "@ya-viene/shared";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { createStore } from "./store";

const TIMEOUT_MS = 10_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** ¿Contestó el servidor la última vez? `undefined`: todavía no se le preguntó. */
export const serverAnswers = createStore<boolean | undefined>(undefined);

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

function baseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (Platform.OS === "web") return "";
  // En desarrollo, el backend corre en la misma computadora que Expo.
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  if (!host) throw new Error("Falta EXPO_PUBLIC_API_URL");
  return `http://${host}:8080`;
}

async function request(path: string, timeout: number): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    // Sin caché del teléfono: haría pasar por recién llegada una respuesta vieja.
    const response = await fetch(baseUrl() + path, { signal: abort.signal, cache: "no-store" });
    serverAnswers.set(response.status < 500);
    if (!response.ok) throw new HttpError(response.status);
    // El cuerpo también cuenta para el límite de tiempo.
    return await response.text();
  } catch (error) {
    if (!(error instanceof HttpError)) serverAnswers.set(false);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function getArrivals(stopId: string): Promise<StopArrivals> {
  return JSON.parse(await request(`/v1/stops/${encodeURIComponent(stopId)}/arrivals`, TIMEOUT_MS)) as StopArrivals;
}

export async function getVehicles(line: string): Promise<LineVehicles> {
  return JSON.parse(await request(`/v1/lines/${encodeURIComponent(line)}/vehicles`, TIMEOUT_MS)) as LineVehicles;
}

export async function getStaticVersion(): Promise<StaticVersion> {
  return JSON.parse(await request("/v1/static/version", TIMEOUT_MS)) as StaticVersion;
}

/** El paquete se devuelve como texto, sin interpretar: lo lee SQLite. */
export function downloadPackage(path: string): Promise<string> {
  return request(path, DOWNLOAD_TIMEOUT_MS);
}
