import assert from "node:assert/strict";
import { test } from "node:test";
import { hasApproximateSuburban, scheduledPasses, tripStatus, type StaticPackage } from "@ya-viene/shared";
import { Fleet } from "../src/live/fleet.ts";
import { stopArrivals } from "../src/live/board.ts";
import { Network } from "../src/static/network.ts";
import { buildFromOpenData, type OpenData } from "../src/static/open-data.ts";
import { addSuburban, destinationName, downloadSuburban, fillTimes, fitPath, readShapes, type SuburbanData } from "../src/static/suburban.ts";
import { PackageBuilder } from "../src/static/builder.ts";
import { local, zip } from "./helpers.ts";

const clockTime = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(5, 16);

/** Tres paradas hacia el norte. La primera está a 10 m de una del STM que va en el mismo sentido. */
const GTFS = {
  "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n1,1,1,1,1,1,0,0,20260302,20261225\n2,0,0,0,0,0,1,0,20260302,20261225\n3,0,0,0,0,0,0,1,20260302,20261225\n",
  "routes.txt": "route_id,agency_id,route_short_name,route_long_name\n5035,18,4D,MDEO./LAS PIEDRAS\n",
  "stops.txt": "stop_id,stop_name,stop_desc,stop_lat,stop_lon\n1,A,Garzon y Colon,-34.8,-56.1801\n17,B,Ruta 5 km 17,-34.79,-56.18\n18,C,,-34.76,-56.18\n",
  "trips.txt": "route_id,service_id,trip_id\n5035,1,h\n5035,1,noche\n5035,3,d\n5035,1,roto\n",
  "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nh,08:00:00,08:00:00,1,1\nh,,,17,2\nh,08:20:00,08:20:00,18,3\n"
    + "noche,23:55:00,23:55:00,1,1\nnoche,,,17,2\nnoche,24:15:00,24:15:00,18,3\nd,09:00:00,09:00:00,1,1\nd,,,17,2\nd,09:20:00,09:20:00,18,3\nroto,10:00:00,10:00:00,1,1\nroto,,,18,2\n",
};
const KML = `<kml><Placemark><SimpleData name="Variante">5035</SimpleData><LineString><coordinates>-56.18,-34.8,0 -56.18,-34.76,0</coordinates></LineString></Placemark></kml>`;

const suburban = (): SuburbanData => ({ gtfs: zip(GTFS), shapes: readShapes(KML) });

function source(extra: Partial<OpenData>): OpenData {
  return {
    timetable: "tipo_dia;cod_variante;frecuencia;cod_ubic_parada;ordinal;hora;dia_anterior\r\n1;8;8000;1;1;800;N\r\n1;8;8000;2;2;805;N\r\n1;9;8000;2;1;800;N\r\n1;9;8000;3;2;805;N\r\n",
    // La 1 va hacia el norte y la 3, enfrente, hacia el sur.
    stops: [["1", -34.8001, -56.18], ["2", -34.75, -56.18], ["3", -34.8, -56.1802]].map(([id, lat, lng]) => ({ id: String(id), name: `P${id}`, point: [Number(lng), Number(lat)] as const })),
    variants: [
      { id: "8", line: "409", destination: "NORTE", shape: [[-56.18, -34.801], [-56.18, -34.75]] },
      { id: "9", line: "409", destination: "SUR", shape: [[-56.1802, -34.75], [-56.1802, -34.801]] },
    ],
    ...extra,
  };
}

/** Con pocos viajes, el armado rechaza el horario por incompleto: acá se agregan sin ese control. */
function build(): { data: StaticPackage; warnings: string[] } {
  const many = Array.from({ length: 4_600 }, (_, i) => i);
  const files = {
    ...GTFS,
    "routes.txt": `${GTFS["routes.txt"]}1,18,999,MDEO./PANDO\n`,
    "trips.txt": GTFS["trips.txt"] + many.map((i) => `1,1,x${i}\n`).join(""),
    "stop_times.txt": GTFS["stop_times.txt"] + many.map((i) => `x${i},07:00:00,07:00:00,17,1\nx${i},07:30:00,07:30:00,18,2\n`).join(""),
  };
  return buildFromOpenData(source({ suburban: { gtfs: zip(files), shapes: readShapes(KML) } }), local("2026-12-10T12:00:00"));
}

test("suburbanos: comparten la parada del STM que va en el mismo sentido y estiman la hora intermedia", () => {
  const { data, warnings } = build();
  const variant = data.variants.find(({ id }) => id === "m5035")!;
  assert.deepEqual(variant.stops.map((i) => data.stops[i]!.id), ["1", "m17", "m18"]);
  assert.deepEqual([variant.line, variant.destination, data.stops[variant.stops[1]!]!.name], ["4D", "Las Piedras", "Ruta 5 Km 17"]);
  // A un cuarto del camino, un cuarto del tiempo.
  assert.deepEqual(scheduledPasses(data, variant, 1, local("2026-12-14T00:00:00"), local("2026-12-14T12:00:00")).map((p) => clockTime(p.at)), ["12-14T08:05"]);
  assert.deepEqual(scheduledPasses(data, variant, 2, local("2026-12-15T00:00:00"), local("2026-12-15T01:00:00")).map((p) => clockTime(p.at)), ["12-15T00:15"]);
  assert.ok(warnings.includes("1 viajes suburbanos sin horario utilizable"));
});

test("suburbanos: domingo en Navidad, nada el 1 de enero, y aproximado al vencer la publicación", () => {
  const { data } = build();
  const variant = data.variants.find(({ id }) => id === "m5035")!;
  const on = (date: string) => scheduledPasses(data, variant, 0, local(`${date}T06:00:00`), local(`${date}T12:00:00`)).map((p) => clockTime(p.at));
  assert.deepEqual([on("2026-12-24"), on("2026-12-25"), on("2026-12-28"), on("2027-01-01")], [["12-24T08:00"], ["12-25T09:00"], ["12-28T08:00"], []]);
  assert.deepEqual(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28"].map((date) => hasApproximateSuburban(data, local(`${date}T10:00:00`))), [false, true, true, true]);
  const service = variant.trips[0]!;
  assert.deepEqual([tripStatus(data, "20261223", service, 28_800), tripStatus(data, "20261228", service, 28_800)], ["scheduled", "estimated"]);
  assert.equal(data.suburbanUntil, "20261225");
});

test("suburbanos: el aviso sale solo si se muestra uno, y el STM no cambia", () => {
  const network = new Network(build().data);
  const at = local("2026-12-28T07:50:00");
  assert.equal(stopArrivals(network, new Fleet(), "1", at)!.notice, "suburban_approximate");
  assert.equal(stopArrivals(network, new Fleet(), "3", at)!.notice, undefined);
  assert.equal(network.untracked.length, 0);
});

test("suburbanos: si el sitio falla se conservan los del paquete anterior", () => {
  const { data: previous } = build();
  const { data, warnings } = buildFromOpenData(source({ suburban: "HTTP 500" }), local("2026-12-11T12:00:00"), previous);
  const trips = (from: StaticPackage) => {
    const variant = from.variants.find(({ id }) => id === "m5035")!;
    return { stops: variant.stops.map((i) => from.stops[i]!), shape: variant.shape, destination: variant.destination, passes: scheduledPasses(from, variant, 2, local("2026-12-14T00:00:00"), local("2026-12-16T00:00:00")) };
  };
  assert.deepEqual(trips(data), trips(previous));
  assert.deepEqual([data.suburbanUntil, data.approximate], [previous.suburbanUntil, previous.approximate]);
  assert.ok(warnings.includes("suburbanos sin renovar (HTTP 500)"));
  assert.equal(buildFromOpenData(source({ suburban: "HTTP 500" }), local("2026-12-11T12:00:00")).data.suburbanUntil, undefined);
});

test("suburbanos: un horario incompleto se rechaza sin perder el STM", () => {
  assert.throws(() => addSuburban(new PackageBuilder(), suburban()), /incompleto/);
  const { data } = buildFromOpenData(source({ suburban: suburban() }), local("2026-12-10T12:00:00"));
  assert.deepEqual(data.variants.map(({ id }) => id), ["8", "9"]);
});

test("suburbanos: la dirección de los archivos sale del catálogo", async () => {
  const asked: string[] = [];
  const fetcher = (async (input: string) => {
    asked.push(input);
    if (input.includes("package_show")) {
      return Response.json({ result: { resources: [{ name: "Otro", format: "CSV", url: "https://x/otro.csv" }, { name: "Horarios Metropolitanos GTFS", format: "ZIP", url: "https://x/gtfs_nuevo.zip" }, { name: "Recorridos", format: "KML", url: "https://x/r.kml" }] } });
    }
    return new Response(input.endsWith(".zip") ? new Uint8Array(zip(GTFS)) : KML);
  }) as typeof fetch;
  const data = await downloadSuburban(fetcher);
  assert.ok(asked.includes("https://x/gtfs_nuevo.zip"));
  assert.deepEqual([...data.shapes.keys()], ["5035"]);
});

test("suburbanos: arma un trazo cortado y dado vuelta, y descarta el que no pasa por las paradas", () => {
  const stops = [-34.8, -34.79, -34.78, -34.77, -34.76].map((lat) => [-56.18, lat] as const);
  const fit = fitPath([[[-56.18, -34.76], [-56.18, -34.78]], [[-56.18, -34.8], [-56.18, -34.78]]], stops)!;
  assert.ok(fit.along.every((meters, i) => Math.abs(meters - i * 1_112) < 5));
  assert.equal(fitPath([[[-56.3, -34.8], [-56.3, -34.76]]], stops), undefined);
});

test("suburbanos: horas estimadas al minuto y destinos legibles", () => {
  assert.deepEqual(fillTimes([0, Number.NaN, Number.NaN, 600], [0, 100, 100, 1_000]), [0, 60, 60, 600]);
  assert.deepEqual(fillTimes([0, Number.NaN, 600], [0, 0, 0]), [0, 300, 600]);
  assert.deepEqual(["MDEO./STA.LUCIA (Directo)", "PANDO (MAZUCHI Y VIA)/MDEO.", "MDEO./KM 26,500 R.8 (x Cno.Ventura)", "MDEO./P.PLATA(PORTUARIOS)", "TNAL.STA.MONICA/MDEO. (SEMI-DIRECTO)", "C/P.PASCUAL x PENINO"].map(destinationName),
    ["Santa LUCIA (directo)", "Montevideo", "Ruta 8 km 26,5", "Parque del Plata", "Montevideo (semidirecto)", "Playa Pascual"]);
});
