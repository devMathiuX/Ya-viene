import Storage from "expo-sqlite/kv-store";
import { parsePlaces, putPlace, type SavedPlace } from "../lib/places";
import { createStore, useStore } from "./store";

const KEY = "lugares";
/** Queda solo en el teléfono. */
const store = createStore<SavedPlace[]>(parsePlaces(Storage.getItemSync(KEY)));

/** Casa, trabajo y los demás lugares guardados. */
export function usePlaces(): SavedPlace[] {
  return useStore(store);
}

export function savePlace(place: SavedPlace): void {
  update(putPlace(store.get(), place));
}

export function removePlace(id: string): void {
  update(store.get().filter((place) => place.id !== id));
}

function update(next: SavedPlace[]): void {
  store.set(next);
  Storage.setItemSync(KEY, JSON.stringify(next));
}
