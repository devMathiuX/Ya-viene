import Storage from "expo-sqlite/kv-store";
import { parseFavorites, toggleFavorite, type Favorite } from "../lib/favorites";
import { createStore, useStore } from "./store";

const KEY = "favoritos";
const store = createStore<Favorite[]>(parseFavorites(Storage.getItemSync(KEY)));

export function useFavorites(): Favorite[] {
  return useStore(store);
}

export function toggle(stopId: string, stopName: string, line?: string): void {
  const next = toggleFavorite(store.get(), stopId, stopName, line);
  store.set(next);
  Storage.setItemSync(KEY, JSON.stringify(next));
}
