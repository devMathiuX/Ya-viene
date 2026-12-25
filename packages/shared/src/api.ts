/** Contrato de la API propia. Las horas son milisegundos desde 1970. */

/** `live`: sale de la posición de un ómnibus. `scheduled`: horario teórico. */
export type ArrivalType = "live" | "scheduled";

/**
 * `ok`: posiciones al día. `stale`: la última consulta buena tiene más de 90 s.
 * `off`: el servidor no tiene credenciales o todavía no recibió posiciones.
 */
export type LiveStatus = "ok" | "stale" | "off";

/**
 * `special_schedule`: rige un horario especial que todavía no se publicó. Los teóricos son aproximados y puede haber menos ómnibus.
 * `suburban_approximate`: lo mismo, pero solo para las líneas suburbanas que se muestran.
 */
export type Notice = "special_schedule" | "suburban_approximate";

/** Lo que se sabe que tiene un ómnibus: eléctrico, aire acondicionado, piso bajo o plataforma elevadora. */
export type BusFeature = "electric" | "air" | "low_floor" | "lift";

export interface Arrival {
  type: ArrivalType;
  line: string;
  variantId: string;
  destination: string;
  arrivalAt: number;
  /** Solo en vivo: ómnibus y hora de la posición usada. */
  vehicleId?: string;
  positionAt?: number;
  /** Solo en vivo. Si algo falta, el ómnibus no lo tiene o la fuente no lo informa: no se puede distinguir. */
  features?: BusFeature[];
}

export interface StopArrivals {
  stopId: string;
  /** Hora del servidor. Sirve para corregir un teléfono con la hora mal puesta. */
  generatedAt: number;
  /** Última actualización de las posiciones; `null` si nunca hubo. */
  updatedAt: number | null;
  live: LiveStatus;
  notice?: Notice;
  /** Los datos vienen del simulador. Nunca aparece en producción. */
  simulated?: true;
  arrivals: Arrival[];
}

export interface LineVehicle {
  id: string;
  variantId: string;
  destination: string;
  /** [longitud, latitud] */
  position: [number, number];
  at: number;
  features?: BusFeature[];
}

export interface LineVehicles {
  line: string;
  generatedAt: number;
  updatedAt: number | null;
  live: LiveStatus;
  simulated?: true;
  vehicles: LineVehicle[];
}

export interface StaticVersion {
  version: string;
  /** Ruta de descarga, relativa al servidor. */
  path: string;
  /** Tamaño comprimido. */
  bytes: number;
  generatedAt: number;
}
