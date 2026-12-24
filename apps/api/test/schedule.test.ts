import assert from "node:assert/strict";
import { test } from "node:test";
import { decodePolyline, encodePolyline, hasSpecialSchedule, scheduledPasses, tripStatus } from "@ya-viene/shared";
import { placeName } from "../src/static/builder.ts";
import { buildFromGtfs } from "../src/static/gtfs.ts";
import { buildFromOpenData } from "../src/static/open-data.ts";
import { local, smallPackage, zip } from "./helpers.ts";

const HEADER = "tipo_dia;cod_variante;frecuencia;cod_ubic_parada;ordinal;hora;dia_anterior";
const clockTime = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(5, 16);

test("un viaje de las 24:10 aparece en la madrugada del día siguiente", () => {
  const data = smallPackage();
  const passes = scheduledPasses(data, data.variants[0]!, 1, local("2026-12-29T00:00:00"), local("2026-12-29T01:00:00"));
  assert.deepEqual(passes.map((p) => clockTime(p.at)), ["12-29T00:13"]);
});

test("con horario especial no publicado los teóricos son aproximados, y antes y después no", () => {
  const data = smallPackage({ "20261223": [0], "20261224": [0], "20261225": [0], "20261228": [0] }, { "20261224": [14_400, 108_000], "20261225": [0, 14_400] });
  const on = (from: string, to: string) => scheduledPasses(data, data.variants[0]!, 0, local(from), local(to)).map((p) => clockTime(p.at));
  assert.deepEqual(on("2026-12-24T00:00:00", "2026-12-25T05:00:00"), ["12-24T00:10", "12-24T10:00", "12-24T10:30", "12-25T00:10"]);
  // El viaje de las 24:10 del 23 todavía es horario común; el del 24, no.
  assert.deepEqual([tripStatus(data, "20261223", 0, 87_000), tripStatus(data, "20261224", 0, 87_000), tripStatus(data, "20261224", 1, 87_000)], ["scheduled", "estimated", "no"]);
  assert.deepEqual(on("2026-12-25T05:00:00", "2026-12-25T10:15:00"), ["12-25T10:00"]);
  assert.deepEqual(["2026-12-24T03:59:00", "2026-12-24T04:00:00", "2026-12-25T03:59:00", "2026-12-25T04:00:00"].map((t) => hasSpecialSchedule(data, local(t))), [false, true, true, false]);
});

test("los días especiales van de las 4 a las 4 y se encadenan", () => {
  const { data } = openData(["1;8;8000;1;1;800;N", "1;8;8000;2;2;805;N"]);
  const { special } = data;
  assert.deepEqual([special["20261224"], special["20261225"], special["20261226"], special["20261227"]], [[14_400, 108_000], [0, 108_000], [0, 14_400], undefined]);
  assert.deepEqual([special["20261231"], special["20270101"], special["20270102"]], [[14_400, 108_000], [0, 108_000], [0, 14_400]]);
});

test("sin horario publicado: el 31 como un día hábil, Navidad como un domingo y el 1 de enero nada", () => {
  const { passes, data } = openData(["1;8;8000;1;1;800;N", "1;8;8000;2;2;805;N", "3;8;9000;1;1;900;N", "3;8;9000;2;2;905;N"]);
  assert.deepEqual(passes(0, "2026-12-24T00:00:00", "2026-12-26T00:00:00"), ["12-24T08:00", "12-25T09:00"]);
  assert.deepEqual(passes(0, "2026-12-31T00:00:00", "2027-01-02T00:00:00"), ["12-31T08:00"]);
  assert.deepEqual(data.days["20270101"], []);
});

test("una fecha sin dato no inventa servicio", () => {
  const data = smallPackage();
  assert.equal(scheduledPasses(data, data.variants[0]!, 0, local("2027-02-10T00:00:00"), local("2027-02-10T23:59:00")).length, 0);
});

test("polilínea de ida y vuelta", () => {
  const points: [number, number][] = [[-56.18001, -34.86], [-56.17, -34.87123], [-56.19, -34.9]];
  assert.deepEqual(decodePolyline(encodePolyline(points)), points);
});

test("nombres con mayúsculas solo donde van", () => {
  assert.equal(placeName("AV DE LAS INSTRUCCIONES y  8 DE OCTUBRE"), "Av de las Instrucciones y 8 de Octubre");
  assert.equal(placeName("ORDÓÑEZ"), "Ordóñez");
});

/** Los días con horario de cada viaje, como "AAAA-MM-DD hh:mm" de la segunda parada. */
function openData(rows: string[]) {
  const { data, warnings } = buildFromOpenData({
    timetable: `${HEADER}\r\n${rows.join("\r\n")}\r\n`,
    stops: [1, 2, 3].map((i) => ({ id: String(i), name: `P${i}`, point: [-56.18, -34.86 - i / 100] as const })),
    variants: [{ id: "8", line: "402", destination: "MALVIN", shape: [[-56.18, -34.86], [-56.18, -34.9]] }],
  }, local("2026-12-10T12:00:00"));
  return { data, warnings, passes: (stop: number, from: string, to: string) =>
    scheduledPasses(data, data.variants[0]!, stop, local(from), local(to)).map((p) => clockTime(p.at)) };
}

test("datos abiertos: un viaje de viernes que cruza la medianoche no se repite el sábado", () => {
  const { passes } = openData(["1;8;23500;1;1;2350;N", "1;8;23500;2;2;2359;N", "1;8;23500;3;3;5;N", "2;8;23500;3;3;5;S"]);
  assert.deepEqual(passes(2, "2026-12-11T12:00:00", "2026-12-13T12:00:00"), ["12-12T00:05"]);
  assert.deepEqual(passes(2, "2026-12-06T12:00:00", "2026-12-07T12:00:00"), []);
});

test("datos abiertos: une la cola del sábado y la del domingo con su viaje", () => {
  const { passes, data } = openData([
    "2;8;23500;1;1;2350;N", "2;8;23500;2;2;2359;N", "3;8;23500;3;3;5;S",
    "3;8;23500;1;1;2350;N", "3;8;23500;2;2;2358;N", "3;8;23500;3;3;7;*",
  ]);
  assert.equal(data.variants[0]!.trips.length / 4, 2);
  assert.deepEqual(passes(2, "2026-12-12T12:00:00", "2026-12-15T12:00:00"), ["12-13T00:05", "12-14T00:07"]);
});

test("datos abiertos: la madrugada del lunes tiene horario propio", () => {
  const { passes } = openData(["1;8;1000;1;1;100;N", "1;8;1000;2;2;105;N", "3;8;1300;1;1;130;*", "3;8;1300;2;2;135;*"]);
  assert.deepEqual(passes(0, "2026-12-14T00:00:00", "2026-12-14T04:00:00"), ["12-14T01:30"]);
  assert.deepEqual(passes(0, "2026-12-15T00:00:00", "2026-12-15T04:00:00"), ["12-15T01:00"]);
});

test("datos abiertos: omite una parada sin ubicación y conserva el viaje", () => {
  const { passes, warnings, data } = openData(["1;8;8000;1;1;800;N", "1;8;8000;99;2;805;N", "1;8;8000;3;3;810;N"]);
  assert.equal(data.variants[0]!.stops.length, 2);
  assert.deepEqual(passes(1, "2026-12-14T00:00:00", "2026-12-14T23:00:00"), ["12-14T08:10"]);
  assert.equal(warnings.length, 1);
});

test("datos abiertos: descarta un recorrido sin paradas ubicables y lo informa", () => {
  const { data, warnings } = openData(["1;8;8000;98;1;800;N", "1;8;8000;99;2;805;N"]);
  assert.equal(data.variants.length, 0);
  assert.deepEqual(warnings, ["2 paradas sin ubicación publicada", "1 viajes sin recorrido utilizable"]);
});

function gtfs(calendarDates?: string) {
  return zip({
    "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nh,1,1,1,1,1,0,0,20261201,20261231\nd,0,0,0,0,0,0,1,20261201,20261231\n",
    ...(calendarDates ? { "calendar_dates.txt": calendarDates } : {}),
    "routes.txt": "route_id,route_short_name\nr,158\n",
    "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\n1,A,-34.87,-56.18\n2,B,-34.88,-56.18\n3,C,-34.89,-56.18\n",
    "trips.txt": "route_id,service_id,trip_id,shape_id,trip_headsign\nr,h,v,3927,CENTRO\nr,h,corto,3927,CENTRO\nr,d,dom,3927,CENTRO\n",
    "shapes.txt": "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n3927,-34.87,-56.18,1\n3927,-34.89,-56.18,2\n",
    "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nv,24:05:00,24:05:00,1,1\nv,24:10:00,24:10:00,2,2\nv,24:15:00,24:15:00,3,3\ncorto,08:00:00,08:00:00,2,1\ncorto,08:05:00,08:05:00,3,2\ndom,09:00:00,09:00:00,1,1\ndom,09:05:00,09:05:00,2,2\n",
  });
}

test("GTFS: horas mayores a 24, viajes cortos y fin de vigencia", () => {
  const { data, warnings } = buildFromGtfs(gtfs(), local("2026-12-10T12:00:00"));
  assert.deepEqual(warnings, []);
  const at = (stop: number, from: string, to: string) => scheduledPasses(data, data.variants[0]!, stop, local(from), local(to)).map((p) => clockTime(p.at));
  assert.deepEqual(at(1, "2026-12-11T00:00:00", "2026-12-11T12:00:00"), ["12-11T00:10", "12-11T08:00"]);
  // El calendario termina el 31 de diciembre: el 4 de enero no hay dato, aunque sea lunes.
  assert.deepEqual(at(1, "2027-01-04T05:00:00", "2027-01-04T23:00:00"), []);
  assert.equal(data.days["20270104"], undefined);
  assert.deepEqual(data.special["20261225"], [0, 108_000]);
});

test("GTFS: calendar_dates manda en un feriado", () => {
  const { data } = buildFromGtfs(gtfs("service_id,date,exception_type\nh,20261225,2\nd,20261225,1\n"), local("2026-12-10T12:00:00"));
  // Queda solo la madrugada, que todavía es del 24.
  assert.deepEqual(data.special["20261225"], [0, 14_400]);
  const passes = scheduledPasses(data, data.variants[0]!, 0, local("2026-12-25T06:00:00"), local("2026-12-25T23:00:00"));
  assert.deepEqual(passes.map((p) => clockTime(p.at)), ["12-25T09:00"]);
});
