/** Lo que se dicen la app y la página del mapa, que corre aparte dentro de un WebView. */

export type LngLatPair = [number, number];

/** Todo lo que se dibuja sobre el mapa. La app manda solo lo que cambió. */
export interface MapState {
  dark: boolean;
  stops: { id: string; at: LngLatPair }[];
  /** Con una línea elegida se ven solo su recorrido y sus paradas. */
  route: { path: LngLatPair[]; stopIds: string[] } | null;
  buses: { id: string; at: LngLatPair }[];
  selectedStop: string | null;
  selectedBus: string | null;
  here: LngLatPair | null;
}

/** Espacio tapado por los paneles de la app, en píxeles. */
export interface Padding {
  top: number;
  bottom: number;
}

export type ToPage =
  | { type: "state"; state: Partial<MapState> }
  /** Respuesta a `read`, en base64. `null`: no se pudo leer. */
  | { type: "bytes"; request: number; data: string | null }
  | { type: "show"; points: LngLatPair[]; padding: Padding; zoom?: number };

export type FromPage =
  | { type: "ready" }
  /** El mapa se guarda en el teléfono y la página no puede leerlo sola. */
  | { type: "read"; request: number; offset: number; length: number }
  /** Tocó una parada, un ómnibus o nada. */
  | { type: "press"; stopId?: string; busId?: string }
  | { type: "failed"; reason: string };
