import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { resolveVehicles, type LiveBuses, type ReceivedVehicles } from "../lib/vehicles";
import { getVehicles } from "./api";

const REFRESH_MS = 15_000;

/** Ómnibus en vivo de una línea hacia un destino, cada 15 s con la pantalla a la vista. */
export function useVehicles(line: string | undefined, destination: string | undefined, now: number): LiveBuses | undefined {
  const focused = useIsFocused();
  const query = useQuery({
    queryKey: ["omnibus", line],
    queryFn: async (): Promise<ReceivedVehicles> => ({ response: await getVehicles(line!), receivedAt: Date.now() }),
    enabled: focused && line !== undefined, refetchInterval: REFRESH_MS, staleTime: REFRESH_MS / 2,
  });
  if (line === undefined || destination === undefined) return undefined;
  const live = resolveVehicles(query.data, destination, Math.max(now, query.data?.receivedAt ?? 0));
  // Falló y no hay nada anterior: no se sabe, que no es lo mismo que «no hay».
  return live ?? (query.isError || query.isPaused ? { status: "none", buses: [], now, simulated: false } : undefined);
}
