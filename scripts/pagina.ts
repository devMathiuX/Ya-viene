// Copia sitio/ a la carpeta indicada. Si hay una versión publicada, pone los enlaces de descarga.
// Uso: node scripts/pagina.ts <salida> [release.json]   (release.json: respuesta de /releases/latest)
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [out, releaseFile] = process.argv.slice(2);
if (!out) throw new Error("Falta la carpeta de salida");

type Release = { tag_name: string; assets: { name: string; browser_download_url: string }[] };

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function replace(html: string, block: string, content: string): string {
  const pattern = new RegExp(`<!-- ${block} -->[\\s\\S]*?<!-- /${block} -->`);
  if (!pattern.test(html)) throw new Error(`No está el bloque «${block}» en sitio/index.html`);
  return html.replace(pattern, () => content);
}

cpSync(join(import.meta.dirname, "../sitio"), out, { recursive: true });

const release: Release | undefined = releaseFile && existsSync(releaseFile) ? JSON.parse(readFileSync(releaseFile, "utf8")) : undefined;
const file = (extension: string) => release?.assets.find((asset) => asset.name.endsWith(extension))?.browser_download_url;
const apk = file(".apk");
const ipa = file(".ipa");

if (release && apk && ipa) {
  const version = escape(release.tag_name.replace(/^v/, ""));
  const page = join(out, "index.html");
  let html = readFileSync(page, "utf8");
  html = replace(html, "descarga", `<p class="acciones"><a class="boton" href="${escape(apk)}">Descargar para Android</a> <a href="#instalar">Tengo iPhone</a></p>
      <p class="nota">Versión ${version}. Se baja de GitHub, no de las tiendas.</p>`);
  html = replace(html, "estado", `<p>No está en Google Play ni en App Store. Bajá la versión ${version} para <a href="${escape(apk)}">Android (.apk)</a> o para <a href="${escape(ipa)}">iPhone (.ipa)</a>.</p>`);
  writeFileSync(page, html);
  console.log(`Página con la versión ${version}`);
} else {
  console.log("Página sin descargas: no hay una versión publicada con .apk y .ipa");
}
