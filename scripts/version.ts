/** Pone en la app la versión de la etiqueta y el número de compilación: `npm run app:version -- 1.2.3 45`. */
import { readFileSync, writeFileSync } from "node:fs";

const [version, build] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || !/^[1-9]\d*$/.test(build ?? "")) throw new Error("Uso: npm run app:version -- 1.2.3 45");
const file = new URL("../apps/mobile/app.json", import.meta.url);
const config = JSON.parse(readFileSync(file, "utf8")) as { expo: { version: string; ios: { buildNumber?: string }; android: { versionCode?: number } } };
config.expo.version = version!;
config.expo.ios.buildNumber = build!;
// Android solo instala encima una versión con un número mayor.
config.expo.android.versionCode = Number(build);
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
