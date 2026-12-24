/**
 * Verifica si `lineVariantId` coincide con el `shape_id` del GTFS y resume el archivo.
 *   npm run fase0:gtfs
 *   npm run fase0:gtfs -- --archivo ruta/google_transit.zip --sin-api
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Feed } from "../gtfs/feed.ts";
import type { LineVariant, Vehicle } from "../imm/types.ts";
import { createClient, DATA_DIR, fail, save, stamp } from "./comun.ts";

const normalizeLine = (line: string): string => line.normalize("NFKC").toUpperCase().replace(/\s+/g, "");

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { archivo: { type: "string" }, "sin-api": { type: "boolean", default: false } } });
  const client = createClient();
  const path = values.archivo ?? join(DATA_DIR, "google_transit.zip");
  if (!existsSync(path)) {
    if (values.archivo) throw new Error(`No existe ${path}`);
    console.log("Descargando el GTFS...");
    save("google_transit.zip", Buffer.from(await (await client.get("/buses/gtfs/static/latest/google_transit.zip")).arrayBuffer()));
  }
  const feed = new Feed(readFileSync(path));
  const shapes = feed.lineByShape();
  const report: Record<string, unknown> = {
    archivos: feed.files,
    vigencia: feed.validity,
    lineas: new Set(feed.routes.values()).size,
    paradas: feed.stops.size,
    viajes: feed.trips.size,
    recorridos: shapes.size,
    traeFeriados: feed.hasCalendarDates,
    fechasConExcepcion: feed.calendar.exceptionDates(),
  };

  if (!values["sin-api"]) {
    const compare = (items: { lineVariantId: number; line: string }[]) => {
      const known = items.filter((item) => shapes.has(String(item.lineVariantId)));
      const sameLine = known.filter((item) => normalizeLine(shapes.get(String(item.lineVariantId))!) === normalizeLine(item.line));
      return {
        total: items.length,
        conRecorrido: known.length,
        mismaLinea: sameLine.length,
        porcentaje: items.length ? Math.round((1000 * sameLine.length) / items.length) / 10 : null,
        lineasSinRecorrido: [...new Set(items.filter((i) => !shapes.has(String(i.lineVariantId))).map((i) => i.line))].slice(0, 40),
      };
    };
    report.variantes = compare(await client.getJson<LineVariant[]>("/buses/linevariants"));
    report.omnibusEnVivo = compare(await client.getJson<Vehicle[]>("/buses", { subsystem: 1 }));
  }
  console.log(JSON.stringify(report, null, 2));
  console.log(`\nGuardado en ${save(`gtfs-${stamp()}.json`, JSON.stringify(report, null, 2))}`);
}

main().catch(fail);
