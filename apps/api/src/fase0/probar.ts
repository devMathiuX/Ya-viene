/**
 * Prueba el token y cada endpoint una vez.
 *   npm run fase0:probar -- --desde uruguay
 */
import { parseArgs } from "node:util";
import { ImmError, TOKEN_URLS } from "../imm/client.ts";
import { parseTimestamp, type Vehicle } from "../imm/types.ts";
import { createClient, fail, percentile, save, stamp } from "./comun.ts";

interface Result {
  prueba: string;
  ok: boolean;
  ms: number;
  detalle: string;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { desde: { type: "string", default: "sin indicar" }, parada: { type: "string", default: "3991" } } });
  const client = createClient();
  const results: Result[] = [];

  async function check(prueba: string, run: () => Promise<string>): Promise<boolean> {
    const start = performance.now();
    let result: Result;
    try {
      const detalle = await run();
      result = { prueba, ok: true, ms: 0, detalle };
    } catch (error) {
      result = { prueba, ok: false, ms: 0, detalle: error instanceof ImmError ? error.message : `Error: ${(error as Error).message}` };
    }
    result.ms = Math.round(performance.now() - start);
    results.push(result);
    console.log(`${result.ok ? "OK   " : "FALLA"} ${prueba} (${result.ms} ms): ${result.detalle}`);
    return result.ok;
  }

  await check("GET /buses sin token", async () => {
    const response = await client.getAnonymous("/buses?lines=158");
    await response.body?.cancel();
    return `HTTP ${response.status}${response.ok ? ", no pide token" : ", pide token"}`;
  });

  const working: string[] = [];
  for (const [name, url] of Object.entries(TOKEN_URLS)) {
    client.tokenUrl = url;
    client.forgetToken();
    const ok = await check(`Token, URL de ${name}`, async () => {
      await client.token();
      return `dura ${client.tokenLifetimeS} s`;
    });
    if (ok) working.push(url);
  }

  if (working[0]) {
    if (client.tokenUrl !== working[0] && !working.includes(client.tokenUrl)) {
      client.tokenUrl = working[0];
    }
    await check("GET /buses", async () => {
      const buses = await client.getJson<Vehicle[]>("/buses", { subsystem: 1 });
      const now = Date.now();
      const ages = buses.map((bus) => (now - parseTimestamp(bus.timestamp)) / 1000).filter(Number.isFinite);
      const old = ages.filter((age) => age > 90).length;
      const show = (p: number) => `${Math.round(percentile(ages, p) ?? Number.NaN)} s`;
      return `${buses.length} ómnibus. Antigüedad: mediana ${show(50)}, percentil 90 ${show(90)}, ${old} con más de 90 s`;
    });
    let lines: string[] = [];
    await check(`GET /buses/busstops/${values.parada}/lines`, async () => {
      const found = await client.getJson<{ line?: string }[]>(`/buses/busstops/${values.parada}/lines`);
      lines = found.map((item) => item.line).filter((line) => line !== undefined);
      return lines.join(", ") || `${found.length} elementos sin campo "line": ${Object.keys(found[0] ?? {}).join(", ")}`;
    });
    await check(`GET /buses/busstops/${values.parada}/upcomingbuses`, async () => {
      if (lines.length === 0) throw new Error("no se pudo obtener la lista de líneas");
      const found = await client.getJson<{ line: string; eta: number; distance: number }[]>(
        `/buses/busstops/${values.parada}/upcomingbuses`,
        { lines: lines.join(","), amountperline: 3 },
      );
      return `${found.length} arribos. ${found.slice(0, 4).map((b) => `${b.line}: ${b.eta} s a ${b.distance} m`).join("; ")}`;
    });
    for (const path of ["/buses/busstops", "/buses/linevariants"]) {
      await check(`GET ${path}`, async () => {
        const text = await (await client.get(path)).text();
        return `${(JSON.parse(text) as unknown[]).length} elementos, ${(text.length / 1e6).toFixed(1)} MB`;
      });
    }
    await check("GET version.txt del GTFS", async () => {
      return (await (await client.get("/buses/gtfs/static/latest/version.txt")).text()).trim().slice(0, 100);
    });
    await check("GET google_transit.zip", async () => {
      const data = Buffer.from(await (await client.get("/buses/gtfs/static/latest/google_transit.zip")).arrayBuffer());
      save("google_transit.zip", data);
      return `${(data.length / 1e6).toFixed(1)} MB`;
    });
  }

  const path = save(`endpoints-${stamp()}.json`, JSON.stringify({ desde: values.desde, fecha: new Date().toISOString(), results }, null, 2));
  console.log(`\n${results.filter((r) => r.ok).length} de ${results.length} pruebas bien. Guardado en ${path}`);
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

main().catch(fail);
