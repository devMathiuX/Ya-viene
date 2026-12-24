import { openDatabaseAsync } from "expo-sqlite";

if (!globalThis.crossOriginIsolated && location.pathname === "/") {
  // Expo sirve la raíz sin las cabeceras de metro.config.js. Esta ruta es la misma pantalla y sí las lleva.
  location.replace("/(tabs)");
} else {
  // En el navegador, SQLite carga aparte y las lecturas directas fallan hasta que está listo.
  void openDatabaseAsync(":memory:").then(() => import("expo-router/entry"));
}
