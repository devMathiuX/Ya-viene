export interface GeoPoint {
  type: "Point";
  /** [longitud, latitud] */
  coordinates: [number, number];
}

export interface Vehicle {
  busId: string | number;
  timestamp: string;
  location: GeoPoint;
  line: string;
  lineVariantId: number;
  /** Hora de salida del viaje, "HH:MM". El nombre está escrito así en la API. */
  frecuency?: string;
  destination?: string;
  subsystemId?: number;
}

export interface UpcomingBus {
  busId: string | number;
  line: string;
  lineVariantId: number;
  /** Segundos. */
  eta: number;
  /** Metros recorridos desde el inicio, no los que faltan (medido en la fase 0). No usar como distancia a la parada. */
  distance: number;
  location?: GeoPoint;
}

export interface LineVariant {
  lineVariantId: number;
  line: string;
  destination?: string;
}

export interface BusStop {
  busstopId: number;
  street1?: string;
  street2?: string;
  location: GeoPoint;
}

/** `/buses` responde "bus:50:680" y `upcomingbuses`, "50:680". */
export function busKey(id: string | number): string {
  return String(id).replace(/^bus:/, "");
}

/**
 * La especificación dice UTC, pero hay respuestas reales con desfase "-03:00" o "-03".
 * Una hora sin desfase se toma como UTC. Devuelve milisegundos o NaN.
 */
export function parseTimestamp(raw: string): number {
  let value = raw.trim();
  if (/T.*[+-]\d{2}$/.test(value)) value += ":00";
  else if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) value += "Z";
  return Date.parse(value);
}
