/**
 * Registra posiciones y arribos anunciados en una parada para compararlos después.
 *   npm run fase0:registrar -- --parada 3991 --minutos 90
 * Usa 4 llamadas por minuto a /buses y 2 a upcomingbuses, más la renovación del token.
 */
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { UpcomingBus, Vehicle } from "../imm/types.ts";
import { createClient, fail, save, stamp } from "./comun.ts";

const EVERY_MS = 15_000;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { parada: { type: "string", default: "3991" }, minutos: { type: "string", default: "90" }, lineas: { type: "string" } },
  });
  const minutes = Number(values.minutos);
  if (!/^\d+$/.test(values.parada) || !(minutes > 0)) throw new Error("Usá --parada con un número y --minutos mayor que cero");
  const client = createClient();
  const lines = values.lineas?.split(",") ??
    (await client.getJson<{ line?: string }[]>(`/buses/busstops/${values.parada}/lines`)).map((item) => item.line).filter((line) => line !== undefined);
  if (lines.length === 0) throw new Error("La parada no devolvió líneas. Indicalas con --lineas 158,150");

  const path = save(`registro-${values.parada}-${stamp()}.jsonl`, "");
  const write = (row: object) => appendFileSync(path, `${JSON.stringify(row)}\n`);
  write({ kind: "inicio", at: Date.now(), stop: values.parada, lines });
  console.log(`Parada ${values.parada}, líneas ${lines.join(", ")}. ${minutes} minutos. Ctrl+C corta sin perder lo registrado.`);

  const end = Date.now() + minutes * 60_000;
  let errors = 0;
  const attempt = async (what: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      errors++;
      write({ kind: "error", at: Date.now(), what, message: (error as Error).message });
    }
  };

  for (let round = 0; Date.now() < end; round++) {
    const started = Date.now();
    await attempt("buses", async () => {
      const buses = await client.getJson<Vehicle[]>("/buses", { subsystem: 1, lines: lines.join(",") });
      write({ kind: "buses", at: Date.now(), used: client.limiter.used(), buses });
    });
    if (round % 2 === 0) {
      await attempt("upcoming", async () => {
        const buses = await client.getJson<UpcomingBus[]>(`/buses/busstops/${values.parada}/upcomingbuses`, { lines: lines.join(","), amountperline: 3 });
        write({ kind: "upcoming", at: Date.now(), used: client.limiter.used(), buses });
      });
    }
    process.stdout.write(`\r${Math.max(0, Math.ceil((end - Date.now()) / 60_000))} min restantes, ${client.limiter.used()} llamadas en el último minuto, ${errors} errores   `);
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, started + EVERY_MS - Date.now())));
  }
  write({ kind: "fin", at: Date.now() });
  console.log(`\nGuardado en ${path}\nAhora corré: npm run fase0:analizar -- --registro "${path}"`);
}

main().catch(fail);
