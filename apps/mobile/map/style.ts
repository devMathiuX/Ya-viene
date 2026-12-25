import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

const COLORS = {
  dark: {
    land: "#0F1B2D", water: "#0A3350", green: "#15312F", building: "#15243A", minor: "#24364F", major: "#34496A", highway: "#46608A", casing: "#0F1B2D",
    label: "#A9B6C8", place: "#F5F7FA", halo: "#0F1B2D", stop: "#1A2A40", stopEdge: "#A9B6C8", mark: "#F5F7FA", routeEdge: "#0F1B2D", live: "#2ED3A3", onLive: "#0F1B2D",
  },
  light: {
    land: "#F5F7FA", water: "#BBD7E8", green: "#DCEBDD", building: "#E8ECF1", minor: "#FFFFFF", major: "#FFFFFF", highway: "#FFFFFF", casing: "#CBD4DF",
    label: "#526073", place: "#0F1B2D", halo: "#F5F7FA", stop: "#FFFFFF", stopEdge: "#526073", mark: "#0F1B2D", routeEdge: "#0F1B2D", live: "#0B7A5B", onLive: "#FFFFFF",
  },
};
export type MapColors = (typeof COLORS)["dark"];
export const BRAND = "#FFC72C";
export const HERE = "#3B82F6";

export const colorsFor = (dark: boolean): MapColors => (dark ? COLORS.dark : COLORS.light);

type Width = [zoom: number, width: number][];
const grow = (stops: Width) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops.flat()] as unknown as number;

const ROADS: { kind: string; from: number; color: "minor" | "major" | "highway"; width: Width }[] = [
  { kind: "minor_road", from: 12, color: "minor", width: [[12, 0.5], [14, 2], [16, 7], [18, 20]] },
  { kind: "major_road", from: 8, color: "major", width: [[8, 0.6], [12, 2], [14, 4.5], [16, 11], [18, 28]] },
  { kind: "highway", from: 6, color: "highway", width: [[6, 0.6], [12, 3], [14, 6], [16, 13], [18, 32]] },
];

/** Mapa de fondo apagado: lo que se tiene que ver son el recorrido, las paradas y los ómnibus. */
export function buildStyle(dark: boolean, tiles: string): StyleSpecification {
  const c = colorsFor(dark);
  const base = { source: "ciudad" } as const;
  const kindIs = (...kinds: string[]) => ["in", ["get", "kind"], ["literal", kinds]] as unknown as boolean;
  const road = (kind: string) => ({ ...base, type: "line" as const, "source-layer": "roads", filter: kindIs(kind) });
  const text = (size: number | Width, color: string) => ({
    layout: { "text-field": ["get", "name"] as unknown as string, "text-font": ["Barlow"], "text-size": typeof size === "number" ? size : (["interpolate", ["linear"], ["zoom"], ...size.flat()] as unknown as number) },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.5 },
  });
  const layers: LayerSpecification[] = [
    { id: "fondo", type: "background", paint: { "background-color": c.land } },
    { ...base, id: "verde", type: "fill", "source-layer": "landuse", filter: kindIs("park", "cemetery", "golf_course", "forest", "wood", "grass", "nature_reserve", "recreation_ground", "garden"), paint: { "fill-color": c.green } },
    { ...base, id: "agua", type: "fill", "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.water } },
    { ...base, id: "arroyos", type: "line", "source-layer": "water", minzoom: 11, filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": c.water, "line-width": 1.5 } },
    { ...base, id: "edificios", type: "fill", "source-layer": "buildings", minzoom: 14.5, paint: { "fill-color": c.building } },
    ...ROADS.map(({ kind, from, width }): LayerSpecification => ({
      ...road(kind), id: `${kind}-borde`, minzoom: from, layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.casing, "line-width": grow(width.map(([zoom, size]) => [zoom, size + 2])) },
    })),
    ...ROADS.map(({ kind, from, color, width }): LayerSpecification => ({
      ...road(kind), id: kind, minzoom: from, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c[color], "line-width": grow(width) },
    })),
    { ...road("rail"), id: "vias", minzoom: 12, paint: { "line-color": c.label, "line-width": 1, "line-opacity": 0.4, "line-dasharray": [4, 3] } },
    { ...base, id: "calles-grandes", type: "symbol", "source-layer": "roads", minzoom: 12.5, filter: kindIs("major_road", "highway"), ...withLine(text([[12, 11], [16, 14]], c.label)) },
    { ...base, id: "calles", type: "symbol", "source-layer": "roads", minzoom: 14.5, filter: kindIs("minor_road"), ...withLine(text([[14, 11], [17, 14]], c.label)) },
    { ...base, id: "barrios", type: "symbol", "source-layer": "places", maxzoom: 15.5, filter: kindIs("neighbourhood", "macrohood", "locality"), ...text([[10, 12], [14, 16]], c.place) },
  ];
  // Sin `glyphs`: las letras se dibujan en el teléfono con la tipografía de la app, sin pedirlas a nadie.
  return {
    version: 8, sources: { ciudad: { type: "vector", tiles: [tiles], maxzoom: 14, minzoom: 0 } }, layers,
  };
}

function withLine<T extends { layout: object; paint: object }>({ layout, paint }: T) {
  return { layout: { ...layout, "symbol-placement": "line" as const }, paint };
}
