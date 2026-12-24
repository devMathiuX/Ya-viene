import { isPlace, isSamePlace, parseList } from "./history.ts";
import type { Place } from "./place.ts";

/** En el orden en que se ofrecen. Los dibujos están en `ui/icon.tsx`. */
export const PLACE_ICONS = {
  home: "Casa", work: "Trabajo", study: "Estudio", heart: "Corazón", person: "Persona", star: "Estrella",
  shop: "Compras", food: "Comida", cafe: "Café", gym: "Gimnasio", ball: "Cancha", park: "Parque",
  beach: "Playa", music: "Música", health: "Salud", pin: "Marcador",
} as const;

export type PlaceIcon = keyof typeof PLACE_ICONS;

/** Un lugar guardado, con el nombre y el ícono que eligió la persona. */
export interface SavedPlace extends Place {
  id: string;
  label: string;
  icon: PlaceIcon;
}

/** Los dos que se ofrecen siempre, aunque falte cargarlos. */
export const PRESETS: { id: string; label: string; icon: PlaceIcon }[] = [
  { id: "casa", label: "Casa", icon: "home" },
  { id: "trabajo", label: "Trabajo", icon: "work" },
];

export function parsePlaces(text: string | null): SavedPlace[] {
  return parseList(text, (item) => isPlace(item) && ["id", "label"].every((key) => typeof (item as unknown as Record<string, unknown>)[key] === "string"))
    // Una versión más nueva puede haber guardado un ícono que esta no tiene.
    .map((item) => ({ ...(item as SavedPlace), icon: Object.hasOwn(PLACE_ICONS, (item as SavedPlace).icon) ? (item as SavedPlace).icon : "pin" }));
}

/** Reemplaza el que tenga el mismo `id`, o lo agrega al final. */
export function putPlace(list: SavedPlace[], place: SavedPlace): SavedPlace[] {
  return list.some(({ id }) => id === place.id) ? list.map((other) => (other.id === place.id ? place : other)) : [...list, place];
}

export function savedAt(list: SavedPlace[], place: Place): SavedPlace | undefined {
  return list.find((saved) => isSamePlace(saved, place));
}
