import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { resolveBoard, type Board, type Received } from "../lib/board";
import { getArrivals } from "./api";
import { scheduleOf, useStaticData } from "./static";

const REFRESH_MS = 15_000;
const TICK_MS = 5_000;

/** Hora actual, que avanza solo con la pantalla a la vista. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, TICK_MS);
    const listener = AppState.addEventListener("change", tick);
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [focused]);
  return now;
}

/** Arribos de una parada: del servidor cada 15 s con la pantalla a la vista, y mientras tanto los guardados. */
export function useBoard(stopId: string, now: number): { board: Board | undefined; loading: boolean; refresh: () => Promise<unknown> } {
  const focused = useIsFocused();
  const data = useStaticData();
  const query = useQuery({
    queryKey: ["arribos", stopId],
    queryFn: async (): Promise<Received> => ({ response: await getArrivals(stopId), receivedAt: Date.now() }),
    enabled: focused, refetchInterval: REFRESH_MS, staleTime: REFRESH_MS / 2,
  });
  // `now` avanza de a 5 s: una respuesta recién llegada puede ser posterior.
  const board = resolveBoard(query.data, scheduleOf(data, stopId), Math.max(now, query.data?.receivedAt ?? 0));
  return { board, loading: query.isFetching, refresh: query.refetch };
}
