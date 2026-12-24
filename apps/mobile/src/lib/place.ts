import type { Href } from "expo-router";

/** Un lugar de la ciudad: una dirección, un cruce, una parada o un lugar conocido. */
export interface Place {
  name: string;
  detail?: string;
  lng: number;
  lat: number;
}

/** La pantalla con las formas de llegar. Sin `from`, se sale desde donde está la persona. */
export function planHref(to: Place, from?: Place): Href {
  return { pathname: "/viaje", params: { to: JSON.stringify(pick(to)), ...(from ? { from: JSON.stringify(pick(from)) } : {}) } } as Href;
}

/** Solo los campos de un lugar, aunque venga con otros. */
export function pick({ name, detail, lng, lat }: Place): Place {
  return { name, ...(detail ? { detail } : {}), lng, lat };
}

/** Lee un lugar de los parámetros de una pantalla. */
export function parsePlace(text: string | undefined): Place | undefined {
  if (!text) return undefined;
  try {
    const { name, detail, lng, lat } = JSON.parse(text) as Partial<Place>;
    if (typeof name !== "string" || !Number.isFinite(lng) || !Number.isFinite(lat)) return undefined;
    return pick({ name, detail: typeof detail === "string" ? detail : undefined, lng: lng!, lat: lat! });
  } catch {
    return undefined;
  }
}
