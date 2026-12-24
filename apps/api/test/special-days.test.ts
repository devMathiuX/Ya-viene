import assert from "node:assert/strict";
import { test } from "node:test";
import { hasSpecialSchedule, scheduledPasses } from "@ya-viene/shared";
import { buildFromOpenData } from "../src/static/open-data.ts";
import { downloadPublished, parsePage, placeNight, type PublishedTrip } from "../src/static/special-days.ts";
import { local } from "./helpers.ts";

/** Como la página de la Intendencia: una tabla de ida y otra de vuelta. */
function page(title: string, since: string, ...tables: string[][][]): string {
  const row = (cells: string[], i: number) => `<tr data-ri="${i}" class="x">${[...cells, '<button title="Detalle"><span>Detalle</span></button>'].map((cell) => `<td role="gridcell" class="">${cell}</td>`).join("")}</tr>`;
  return `<h2>Línea 402 - ${title}</h2><label>Vigencia desde:</label>\n <label>${since}</label>${tables.map((rows, i) => `<table><tbody id="t:${i}_data" class="y">${rows.map(row).join("")}</tbody></table>`).join("")}`;
}

const trip = (start: number, end: number, changes: Partial<PublishedTrip> = {}): PublishedTrip => ({ line: "402", direction: 0, from: "Malvín", to: "Cerro", start, end, ...changes });

test("lee la página: fecha, sentido, madrugada y filas sin hora", () => {
  const html = page("Horario Especial - Navidad", "25.12.2026", [["Malvín", "23:50", "00:20", "Cerro"], ["", "", "08:37", "Cerro"]], [["Cerro", "00:30", "01:00", "Malvín"]]);
  assert.deepEqual(parsePage(html, "402"), {
    special: true, since: "20261225",
    trips: [trip(1430, 1460), trip(30, 60, { direction: 1, from: "Cerro", to: "Malvín" })],
  });
});

test("la madrugada es de la noche que sigue solo si ese día hay ómnibus hasta tarde", () => {
  const starts = (...trips: number[]) => placeNight(trips.map((start) => trip(start, start + 30))).map(({ start }) => start);
  assert.deepEqual(starts(60, 239, 245, 300, 1330), [1500, 1679, 300, 1330]);
  assert.deepEqual(starts(60, 239, 245, 300, 1200), [245, 300, 1200]);
});

test("busca los horarios especiales y baja solo los de las fechas pedidas", async () => {
  const failed = new Set<string>();
  const fetcher = (async (url: string) => {
    // Cada página falla la primera vez.
    if (!failed.has(url)) {
      failed.add(url);
      throw new TypeError("fetch failed");
    }
    const query = new URL(url).searchParams;
    const type = Number(query.get("tipoDia"));
    const rows = [["Malvín", "08:00", "08:30", "Cerro"]];
    if (type === 1) return new Response(page("Hábiles", "01.12.2026", rows));
    if (type === 3) return new Response(page("Domingos", "01.12.2026", rows));
    if (type === 27) return new Response(page("Horario Especial - Víspera", "24.12.2026", rows));
    if (type === 30) return new Response(page("Horario Especial - Otro", "02.11.2026", rows));
    return new Response(page("", ""));
  }) as typeof fetch;
  const published = await downloadPublished(["402", "103"], (date) => date === "20261224", fetcher, 1);
  assert.deepEqual([...published.special.keys()], ["20261224"]);
  assert.equal(published.special.get("20261224")!.length, 2);
  assert.equal(published.weekday.length, 2);
});

const SOURCE = {
  timetable: [
    "tipo_dia;cod_variante;frecuencia;cod_ubic_parada;ordinal;hora;dia_anterior",
    "1;8;8000;1;1;800;N", "1;8;8000;2;2;810;N", "1;8;8000;3;3;830;N",
    "1;8;18000;1;1;1800;N", "1;8;18000;2;2;1820;N", "1;8;18000;3;3;1850;N",
    "2;8;1000;1;1;100;N", "2;8;1000;2;2;110;N", "2;8;1000;3;3;130;N",
  ].join("\n"),
  stops: [1, 2, 3].map((i) => ({ id: String(i), name: `P${i}`, point: [-56.18, -34.86 - i / 100] as const })),
  variants: [{ id: "8", line: "402", destination: "CERRO", shape: [[-56.18, -34.86], [-56.18, -34.9]] as [number, number][] }],
};
const NOW = local("2026-12-10T12:00:00");
const WEEKDAY = [trip(480, 510), trip(1080, 1130)];

function passes(special: Map<string, PublishedTrip[]> | string, stop: number, from: string, to: string) {
  const published = typeof special === "string" ? special : { weekday: WEEKDAY, sunday: [], special };
  const { data, warnings } = buildFromOpenData({ ...SOURCE, published }, NOW);
  const found = scheduledPasses(data, data.variants[0]!, stop, local(from), local(to)).map((p) => new Date(p.at - 3 * 3_600_000).toISOString().slice(5, 16));
  return { data, warnings, found };
}

test("un horario especial publicado reemplaza al común, con las pasadas del viaje más parecido", () => {
  const special = new Map([["20261225", [trip(540, 570), trip(1140, 1190), trip(1500, 1530)]]]);
  const { data, found } = passes(special, 1, "2026-12-25T00:00:00", "2026-12-26T12:00:00");
  // El viaje de la 1 del sábado común no corre: la madrugada sigue el horario de Navidad.
  assert.deepEqual(found, ["12-25T09:10", "12-25T19:20", "12-26T01:10"]);
  assert.equal(hasSpecialSchedule(data, local("2026-12-25T12:00:00")), false);
  assert.equal(hasSpecialSchedule(data, local("2026-12-24T12:00:00")), true);
});

test("el 31 usa el horario publicado para el 24, con aviso", () => {
  const { data, found } = passes(new Map([["20261224", [trip(540, 570)]]]), 0, "2026-12-31T00:00:00", "2027-01-01T12:00:00");
  assert.deepEqual(found, ["12-31T09:00"]);
  assert.equal(hasSpecialSchedule(data, local("2026-12-31T12:00:00")), true);
});

test("si no se reconocen los viajes o falla la página, queda el aproximado con aviso", () => {
  const unknown = passes(new Map([["20261224", [trip(540, 570, { from: "Otro lado" })]]]), 0, "2026-12-24T00:00:00", "2026-12-24T23:00:00");
  assert.deepEqual(unknown.found, ["12-24T08:00", "12-24T18:00"]);
  assert.equal(hasSpecialSchedule(unknown.data, local("2026-12-24T12:00:00")), true);
  const failed = passes("HTTP 500", 0, "2026-12-24T00:00:00", "2026-12-24T23:00:00");
  assert.deepEqual(failed.found, ["12-24T08:00", "12-24T18:00"]);
  assert.match(failed.warnings.join(), /HTTP 500/);
});
