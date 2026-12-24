/**
 * Prueba de carga con usuarios simulados contra el simulador de la API.
 *   npm run carga -- --usuarios 1000 --segundos 90
 * Cada usuario mira una parada y la actualiza cada 15 s, como la app. Levanta la API y el simulador
 * en procesos aparte, con el reloj en el próximo lunes a las 18, y necesita los horarios ya descargados en DATA_DIR.
 */
import { fork, type ChildProcess } from "node:child_process";
import { Agent, get } from "node:http";
import type { AddressInfo } from "node:net";
import { parseArgs } from "node:util";
import { DAY_MS, dayStart, localDate } from "@ya-viene/shared";
import { createApp } from "../app.ts";
import type { Clock } from "../imm/limiter.ts";
import { percentile } from "../stats.ts";
import { weekday } from "../static/builder.ts";
import { StaticStore } from "../static/store.ts";
import { createSimulator } from "./imm.ts";

const REFRESH_MS = 15_000;
const { values } = parseArgs({ options: {
  usuarios: { type: "string", default: "1000" }, segundos: { type: "string", default: "90" },
  rol: { type: "string" }, desfase: { type: "string", default: "0" }, api: { type: "string", default: "" },
} });
const dataDir = process.env.DATA_DIR || "datos";
const offset = Number(values.desfase);
const clock: Clock = { now: () => Date.now() + offset, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

if (values.rol === "sim") {
  const store = new StaticStore({ dataDir, clock, log: console.log });
  store.load();
  if (!store.state) throw new Error(`No hay horarios en ${dataDir}. Corré antes: npm start`);
  const { server } = createSimulator(store.state.network, clock);
  server.listen(0, "127.0.0.1", () => process.send!({ port: (server.address() as AddressInfo).port, stops: store.state!.network.data.stops.map((stop) => stop.id) }));
} else if (values.rol === "api") {
  const app = await createApp({
    port: 0, host: "127.0.0.1", dataDir, credentials: { clientId: "sim", clientSecret: "sim" },
    apiBase: values.api, tokenUrl: `${values.api}/token`, requestsPerMinute: 300, trustProxy: "127.0.0.1", clientIpHeader: "",
  }, { clock, log: console.log });
  // Sin renovación de horarios: el reloj adelantado la dispararía.
  app.store.load();
  app.collector!.start();
  await app.server.listen({ port: 0, host: "127.0.0.1" });
  process.send!({ port: (app.server.server.address() as AddressInfo).port });
} else await run(Number(values.usuarios), Number(values.segundos));

async function run(users: number, seconds: number): Promise<void> {
  let day = dayStart(localDate(Date.now())) + DAY_MS;
  while (weekday(localDate(day)) !== 0) day += DAY_MS;
  const shift = String(day + 18 * 3_600_000 - Date.now());
  const children: ChildProcess[] = [];
  const launch = (role: string, ...extra: string[]) => new Promise<{ port: number; stops: string[] }>((resolve, reject) => {
    const child = fork(import.meta.filename, ["--rol", role, "--desfase", shift, ...extra], { env: { ...process.env, DATA_DIR: dataDir } });
    children.push(child);
    child.once("message", (message) => resolve(message as { port: number; stops: string[] }));
    child.once("exit", (code) => reject(new Error(`El proceso ${role} terminó con código ${code}`)));
  });
  try {
    const sim = await launch("sim");
    const api = await launch("api", "--api", `http://127.0.0.1:${sim.port}`);
    const base = `http://127.0.0.1:${api.port}`;
    await new Promise((resolve) => setTimeout(resolve, 3_000));

    const statuses: Record<string, number> = {};
    const clientMs: number[] = [];
    let live = 0;
    let scheduled = 0;
    const end = Date.now() + seconds * 1000;
    const agent = new Agent({ keepAlive: true, maxSockets: Infinity });
    await Promise.all(Array.from({ length: users }, async (_, user) => {
      const stop = sim.stops[Math.floor(Math.random() * sim.stops.length)]!;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * REFRESH_MS));
      while (Date.now() < end) {
        const started = performance.now();
        // Una IP por usuario, como en la calle.
        const { status, body } = await request(`${base}/v1/stops/${stop}/arrivals`, agent, `10.${user >> 16}.${(user >> 8) & 255}.${user & 255}`);
        clientMs.push(performance.now() - started);
        statuses[status] = (statuses[status] ?? 0) + 1;
        if (status === 200) {
          for (const arrival of (JSON.parse(body) as { arrivals: { type: string }[] }).arrivals) arrival.type === "live" ? live++ : scheduled++;
        }
        await new Promise((resolve) => setTimeout(resolve, REFRESH_MS));
      }
    }));
    agent.destroy();
    const health = JSON.parse((await request(`${base}/health`)).body) as Record<string, unknown>;
    const stats = JSON.parse((await request(`http://127.0.0.1:${sim.port}/__stats`)).body) as { peakPerMinute: number; rejected: number; calls: number };
    console.log(JSON.stringify({
      usuarios: users, segundos: seconds, pedidos: clientMs.length, respuestas: statuses,
      llamadasExternas: { total: stats.calls, maximoEn60s: stats.peakPerMinute, rechazadas: stats.rejected },
      msEnServidor: health.arrivalsLatencyMs, msEnCliente: { p95: percentile(clientMs, 95) },
      arribos: { live, scheduled }, omnibus: health.buses, diferenciaConSimuladorS: health.officialDifferenceS,
    }, null, 2));
    process.exitCode = stats.peakPerMinute <= 10 && Object.keys(statuses).join() === "200" ? 0 : 1;
  } finally {
    for (const child of children) child.kill();
  }
}

function request(url: string, agent?: Agent, ip?: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    get(url, { ...(agent ? { agent } : {}), headers: ip ? { "x-forwarded-for": ip } : {} }, (response) => {
      let body = "";
      response.setEncoding("utf8").on("data", (chunk: string) => (body += chunk)).on("end", () => resolve({ status: response.statusCode!, body })).on("error", reject);
    }).on("error", reject);
  });
}
