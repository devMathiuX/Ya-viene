import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import * as Network from "expo-network";
import { AppState, Platform } from "react-native";
import { HttpError, serverAnswers } from "./api";
import { createStore, useStore } from "./store";

const online = createStore(true);

export const queryClient = new QueryClient({
  defaultOptions: {
    // Repetir un 404 o un 429 no lo arregla.
    queries: { retry: (failures, error) => failures < 3 && !(error instanceof HttpError && error.status < 500) },
  },
});

export type Connection = "ok" | "offline" | "down";

export function useConnection(): Connection {
  const isOnline = useStore(online);
  const answers = useStore(serverAnswers);
  if (!isOnline) return "offline";
  return answers === false ? "down" : "ok";
}

/** Pausa los pedidos sin conexión o con la app en segundo plano, y los retoma solos. */
export function watchConnection(): () => void {
  const update = ({ isConnected }: Network.NetworkState) => {
    online.set(isConnected !== false);
    onlineManager.setOnline(isConnected !== false);
  };
  void Network.getNetworkStateAsync().then(update, () => undefined);
  const network = Network.addNetworkStateListener(update);
  const state = Platform.OS === "web" ? undefined : AppState.addEventListener("change", (status) => focusManager.setFocused(status === "active"));
  return () => {
    network.remove();
    state?.remove();
  };
}
