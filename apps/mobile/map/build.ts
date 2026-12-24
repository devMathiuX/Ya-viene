/**
 * Arma `assets/map/map.html`: la página del mapa con todo adentro, para que no le pida nada a internet.
 *   npm run map --workspace @ya-viene/mobile
 * Hay que correrlo al cambiar algo de esta carpeta. Una prueba avisa si quedó viejo.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build, type BuildOptions } from "esbuild";

export const OUTPUT = new URL("../assets/map/map.html", import.meta.url);
const require = createRequire(import.meta.url);

/** WebView viejos: los teléfonos que no actualizan. */
const OPTIONS: BuildOptions = { bundle: true, minify: true, format: "iife", target: ["chrome90", "safari15"], write: false, legalComments: "none", charset: "utf8" };

async function bundle(entry: string, define: Record<string, string> = {}): Promise<string> {
  const { outputFiles } = await build({ ...OPTIONS, entryPoints: [entry], define });
  return outputFiles![0]!.text;
}

export async function buildPage(): Promise<string> {
  const worker = await bundle(require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs"));
  const script = await bundle(new URL("page.ts", import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i, ""), { WORKER: JSON.stringify(worker) });
  const css = readFileSync(require.resolve("maplibre-gl/dist/maplibre-gl.css"), "utf8");
  const font = readFileSync(require.resolve("@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf")).toString("base64");
  // La política bloquea cualquier pedido a internet, aunque un cambio futuro lo intente por error.
  return `<!DOCTYPE html>
<!-- Archivo generado por map/build.ts. Incluye MapLibre GL JS (BSD-3-Clause) y PMTiles (BSD-3-Clause). -->
<html lang="es"><head><meta charset="utf-8"><title>Mapa</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src blob:">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>${css}</style>
<style>
@font-face { font-family: Barlow; font-weight: 100 900; src: url(data:font/ttf;base64,${font}); }
html, body, #mapa { margin: 0; height: 100%; background: transparent; overflow: hidden; -webkit-tap-highlight-color: transparent; }
</style></head><body><div id="mapa"></div>
<script>${script.replaceAll("</script", "<\\/script")}</script></body></html>
`;
}

if (import.meta.main) {
  const page = await buildPage();
  writeFileSync(OUTPUT, page);
  console.log(`map.html: ${Math.round(page.length / 1024)} KB`);
}
