import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import type { Point } from "../lib/geo";
import { createStore, useStore } from "./store";

/** `ask`: se puede pedir el permiso. `blocked`: solo se cambia desde los ajustes. `off`: hay permiso, pero no ubicación. */
export type LocationStatus = "checking" | "ask" | "blocked" | "off" | "ready";

/** Vive solo en memoria: no se guarda ni se envía. */
const point = createStore<Point | undefined>(undefined);

export function useLocation(): { status: LocationStatus; point: Point | undefined; request: () => Promise<void> } {
  const [status, setStatus] = useState<LocationStatus>("checking");
  const here = useStore(point);

  const locate = useCallback(async (permission: Location.LocationPermissionResponse) => {
    if (!permission.granted) {
      point.set(undefined);
      return setStatus(permission.canAskAgain ? "ask" : "blocked");
    }
    const save = ({ coords }: Location.LocationObject) => {
      point.set({ lng: coords.longitude, lat: coords.latitude });
      setStatus("ready");
    };
    try {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
      if (last) save(last);
      save(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    } catch {
      setStatus(point.get() ? "ready" : "off");
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void Location.getForegroundPermissionsAsync().then(locate, () => setStatus("off"));
  }, [locate]));

  const request = useCallback(async () => {
    await Location.requestForegroundPermissionsAsync().then(locate, () => setStatus("off"));
  }, [locate]);
  return { status, point: here, request };
}
