/** La página del mapa. Corre dentro de un WebView, sin acceso a internet: todo lo que muestra se lo manda la app. */
import * as maplibre from "maplibre-gl";
import { PMTiles, type RangeResponse, type Source } from "pmtiles";
import type { FromPage, LngLatPair, MapState, ToPage } from "../src/lib/map-messages.ts";
import { BRAND, buildStyle, colorsFor, HERE } from "./style.ts";

declare const WORKER: string;
declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(text: string): void };
  }
}

const CENTER: LngLatPair = [-56.176, -34.893];
const BOUNDS: [LngLatPair, LngLatPair] = [[-56.62, -35.05], [-55.83, -34.6]];
/** Un dedo no es un mouse: se acepta tocar cerca. */
const TOUCH_RADIUS = 22;

function send(message: FromPage): void {
  const text = JSON.stringify(message);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
  else window.parent.postMessage(text, window.origin);
}
const fail = (error: unknown) => send({ type: "failed", reason: error instanceof Error ? error.message : String(error) });

/** Lee el archivo del mapa de a pedazos, a través de la app. */
class PhoneFile implements Source {
  #last = 0;
  readonly #waiting = new Map<number, { resolve(value: RangeResponse): void; reject(error: Error): void }>();
  getKey() {
    return "montevideo";
  }
  getBytes(offset: number, length: number): Promise<RangeResponse> {
    return new Promise((resolve, reject) => {
      const request = ++this.#last;
      this.#waiting.set(request, { resolve, reject });
      send({ type: "read", request, offset, length });
    });
  }
  receive(request: number, data: string | null): void {
    const waiting = this.#waiting.get(request);
    this.#waiting.delete(request);
    if (data === null) return waiting?.reject(new Error("No se pudo leer el mapa guardado"));
    waiting?.resolve({ data: Uint8Array.from(atob(data), (char) => char.charCodeAt(0)).buffer });
  }
}

const file = new PhoneFile();
const tiles = new PMTiles(file);
const state: MapState = { dark: matchMedia("(prefers-color-scheme: dark)").matches, stops: [], route: null, buses: [], selectedStop: null, selectedBus: null, here: null };
let map: maplibre.Map | undefined;

const points = <T extends object>(list: { at: LngLatPair; properties: T }[]) => ({
  type: "FeatureCollection" as const,
  features: list.map(({ at, properties }) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: at }, properties })),
});

/** Los datos de cada capa propia, según el estado. */
const SOURCES = {
  recorrido: () => ({ type: "Feature" as const, geometry: { type: "LineString" as const, coordinates: state.route?.path ?? [] }, properties: {} }),
  paradas: () => {
    const only = state.route && new Set(state.route.stopIds);
    return points(state.stops.filter(({ id }) => !only || only.has(id) || id === state.selectedStop)
      .map(({ id, at }) => ({ at, properties: { id, onRoute: only?.has(id) === true, selected: id === state.selectedStop } })));
  },
  omnibus: () => points(state.buses.map(({ id, at }) => ({ at, properties: { id, selected: id === state.selectedBus } }))),
  aca: () => points(state.here ? [{ at: state.here, properties: {} }] : []),
};
const USED_BY: Partial<Record<keyof MapState, (keyof typeof SOURCES)[]>> = {
  stops: ["paradas"], route: ["recorrido", "paradas"], selectedStop: ["paradas"], buses: ["omnibus"], selectedBus: ["omnibus"], here: ["aca"],
};

function addLayers(target: maplibre.Map): void {
  const c = colorsFor(state.dark);
  for (const [id, data] of Object.entries(SOURCES)) target.addSource(id, { type: "geojson", data: data() });
  target.addImage("bus", busImage(c.live, c.onLive), { pixelRatio: 3 });
  target.addImage("bus-elegido", busImage(c.live, c.onLive, c.mark), { pixelRatio: 3 });
  const line = { type: "line" as const, source: "recorrido", layout: { "line-cap": "round" as const, "line-join": "round" as const } };
  target.addLayer({ ...line, id: "recorrido-borde", paint: { "line-color": c.routeEdge, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 11] } }, "calles-grandes");
  target.addLayer({ ...line, id: "recorrido", paint: { "line-color": BRAND, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 16, 7] } }, "calles-grandes");
  const important = ["any", ["get", "onRoute"], ["get", "selected"]] as unknown as boolean;
  // Miles de paradas juntas no dicen nada: sueltas aparecen de cerca, y las de la línea elegida, antes.
  target.addLayer({
    id: "paradas", type: "circle", source: "paradas", minzoom: 14, filter: ["!", important] as unknown as boolean,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 3, 17, 8], "circle-color": c.stop, "circle-stroke-color": c.stopEdge, "circle-stroke-width": 2 },
  });
  target.addLayer({
    id: "paradas-linea", type: "circle", source: "paradas", minzoom: 12, filter: ["all", ["get", "onRoute"], ["!", ["get", "selected"]]] as unknown as boolean,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 2.5, 17, 9], "circle-color": c.stop, "circle-stroke-color": c.mark, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12, 1.5, 17, 3] },
  });
  target.addLayer({
    id: "parada-elegida", type: "circle", source: "paradas", filter: ["get", "selected"] as unknown as boolean,
    paint: { "circle-radius": 11, "circle-color": BRAND, "circle-stroke-color": c.mark, "circle-stroke-width": 4 },
  });
  target.addLayer({ id: "aca", type: "circle", source: "aca", paint: { "circle-radius": 8, "circle-color": HERE, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 3 } });
  target.addLayer({
    id: "omnibus", type: "symbol", source: "omnibus",
    layout: { "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.75, 14, 1], "icon-image": ["case", ["get", "selected"], "bus-elegido", "bus"], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["case", ["get", "selected"], 1, 0] },
  });
}

/** Un ómnibus visto de frente, dentro de un círculo. */
function busImage(fill: string, ink: string, ring = ink): ImageData {
  const size = 108;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const draw = canvas.getContext("2d")!;
  const circle = (radius: number, color: string) => {
    draw.fillStyle = color;
    draw.beginPath();
    draw.arc(size / 2, size / 2, radius, 0, 2 * Math.PI);
    draw.fill();
  };
  const box = (x: number, y: number, width: number, height: number, radius: number, color: string) => {
    draw.fillStyle = color;
    draw.beginPath();
    draw.roundRect(x, y, width, height, radius);
    draw.fill();
  };
  circle(52, ring);
  circle(ring === ink ? 47 : 43, fill);
  box(33, 73, 9, 12, 3, ink);
  box(66, 73, 9, 12, 3, ink);
  box(30, 27, 48, 51, 9, ink);
  box(36, 36, 36, 20, 3, fill);
  box(36, 64, 9, 6, 3, fill);
  box(63, 64, 9, 6, 3, fill);
  return draw.getImageData(0, 0, size, size);
}

function apply(change: Partial<MapState>): void {
  const restyle = change.dark !== undefined && change.dark !== state.dark;
  Object.assign(state, change);
  if (!map) return;
  if (restyle) return restart(map);
  const stale = new Set((Object.keys(change) as (keyof MapState)[]).flatMap((key) => USED_BY[key] ?? []));
  for (const id of stale) map.getSource<maplibre.GeoJSONSource>(id)?.setData(SOURCES[id]());
}

function restart(target: maplibre.Map): void {
  target.setStyle(buildStyle(state.dark, "mapa://{z}/{x}/{y}"), { diff: false });
  target.once("style.load", () => addLayers(target));
}

function show({ points: list, padding, zoom }: Extract<ToPage, { type: "show" }>): void {
  if (!map || list.length === 0) return;
  const bounds = new maplibre.LngLatBounds(list[0]!, list[0]!);
  for (const point of list) bounds.extend(point);
  // La animación se saltea sola si el teléfono pide reducir movimiento.
  map.fitBounds(bounds, { padding: { top: padding.top + 32, bottom: padding.bottom + 32, left: 32, right: 32 }, maxZoom: zoom ?? 16, duration: 600 });
}

function press(target: maplibre.Map, { x, y }: { x: number; y: number }): void {
  const near = target.queryRenderedFeatures([[x - TOUCH_RADIUS, y - TOUCH_RADIUS], [x + TOUCH_RADIUS, y + TOUCH_RADIUS]], { layers: ["omnibus", "parada-elegida", "paradas-linea", "paradas"] });
  const away = (feature: maplibre.MapGeoJSONFeature) => {
    const at = target.project((feature.geometry as unknown as { coordinates: LngLatPair }).coordinates);
    // Con un ómnibus sobre la parada, el dedo apunta al ómnibus.
    return Math.hypot(at.x - x, at.y - y) - (feature.layer.id === "omnibus" ? 10 : 0);
  };
  const [first] = near.sort((a, b) => away(a) - away(b));
  const id = first && String(first.properties.id);
  send(!id ? { type: "press" } : first.layer.id === "omnibus" ? { type: "press", busId: id } : { type: "press", stopId: id });
}

function receive(event: Event): void {
  const { data } = event as MessageEvent<unknown>;
  if (typeof data !== "string") return;
  const message = JSON.parse(data) as ToPage;
  if (message.type === "bytes") file.receive(message.request, message.data);
  else if (message.type === "state") apply(message.state);
  else if (message.type === "show") show(message);
}

async function start(): Promise<void> {
  await document.fonts.load("600 16px Barlow");
  maplibre.setWorkerUrl(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })));
  maplibre.addProtocol("mapa", async ({ url }, abort) => {
    const [z, x, y] = url.slice("mapa://".length).split("/").map(Number) as [number, number, number];
    const tile = await tiles.getZxy(z, x, y, abort.signal);
    return { data: tile?.data ?? new ArrayBuffer(0) };
  });
  const created = new maplibre.Map({
    container: "mapa", style: buildStyle(state.dark, "mapa://{z}/{x}/{y}"), center: CENTER, zoom: 12, minZoom: 9.5, maxZoom: 18, maxBounds: BOUNDS,
    attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0,
  });
  created.touchZoomRotate.disableRotation();
  created.on("error", ({ error }) => fail(error));
  created.on("click", ({ point }) => press(created, point));
  created.once("style.load", () => {
    addLayers(created);
    map = created;
    send({ type: "ready" });
  });
}

// Android avisa en `document`; iOS y el navegador, en `window`.
window.addEventListener("message", receive);
document.addEventListener("message", receive);
start().catch(fail);
