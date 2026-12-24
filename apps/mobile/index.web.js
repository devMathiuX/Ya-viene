import { openDatabaseAsync } from "expo-sqlite";

// En el navegador, SQLite carga aparte y las lecturas directas fallan hasta que está listo.
void openDatabaseAsync(":memory:").then(() => import("expo-router/entry"));
