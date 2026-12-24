import Storage from "expo-sqlite/kv-store";
import { addStopVisit, addTrip, parseStopVisits, parseTrips, type StopVisit, type Trip } from "../lib/history";
import type { Place } from "../lib/place";
import { createStore, useStore } from "./store";

const TRIPS_KEY = "viajes";
const STOPS_KEY = "paradas-vistas";
/** Quedan solo en el teléfono. */
const trips = createStore<Trip[]>(parseTrips(Storage.getItemSync(TRIPS_KEY)));
const stops = createStore<StopVisit[]>(parseStopVisits(Storage.getItemSync(STOPS_KEY)));

export function useTrips(): Trip[] {
  return useStore(trips);
}

export function useStopVisits(): StopVisit[] {
  return useStore(stops);
}

/** Sin `from`, el viaje salió de donde estaba el teléfono. No hay que pasar esa ubicación: quedaría guardada. */
export function rememberTrip(to: Place, from?: Place): void {
  trips.set(addTrip(trips.get(), to, from, Date.now()));
  Storage.setItemSync(TRIPS_KEY, JSON.stringify(trips.get()));
}

export function rememberStop(stopId: string, stopName: string): void {
  stops.set(addStopVisit(stops.get(), stopId, stopName, Date.now()));
  Storage.setItemSync(STOPS_KEY, JSON.stringify(stops.get()));
}

export function clearHistory(): void {
  trips.set([]);
  stops.set([]);
  Storage.removeItemSync(TRIPS_KEY);
  Storage.removeItemSync(STOPS_KEY);
}
