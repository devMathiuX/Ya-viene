import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNetwork, plan, badgesOf, type Journey, type PlannerData, type RideLeg } from "../src/lib/planner.ts";
import { describeJourney, formatDuration, stepsOf } from "../src/lib/journey.ts";
import { plannerData } from "../src/lib/static-db.ts";
import { at, loadedDb, PACKAGE } from "./helpers.ts";

const always = () => true;
const stop = (id: string, lng: number, lat = -34.9) => ({ id, name: `Parada ${id}`, lng, lat });
const HOUR = 3600;
/** Cada 0,01 grados de longitud hay unos 910 m. Las dos líneas directas y la combinación van de A a D. */
const CITY: PlannerData = {
  stops: [stop("A", -56.2), stop("B", -56.17), stop("C", -56.1698), stop("D", -56.12), stop("E", -56.15, -34.93)],
  variants: [
    { id: "lenta", line: "10", destination: "D", stops: [0, 4, 3], trips: [0, 8 * HOUR + 600, 0, 0] },
    { id: "rapida1", line: "20", destination: "B", stops: [0, 1], trips: [0, 8 * HOUR + 300, 0, 1, 0, 8 * HOUR + 600, 0, 1, 0, 9 * HOUR, 0, 1] },
    { id: "rapida2", line: "30", destination: "D", stops: [2, 3], trips: [0, 8 * HOUR + 1500, 0, 1] },
  ],
  profiles: [[1800, 1800], [600]],
};
const A = { lng: -56.2, lat: -34.9 };
const D = { lng: -56.12, lat: -34.9 };
const rides = ({ legs }: Journey) => legs.filter((leg): leg is RideLeg => leg.kind === "ride");
const linesOf = (journey: Journey, data = CITY) => rides(journey).map(({ variant }) => data.variants[variant]!.line);

test("ofrece la combinación rápida y la directa sin transbordos", () => {
  const journeys = plan(buildNetwork(CITY), A, D, at("08:00"), always);
  assert.deepEqual(journeys.map((journey) => linesOf(journey)), [["20", "30"], ["10"]]);
  assert.deepEqual(badgesOf(journeys).map(([first]) => first), ["fastest", "fewest"]);
  assert.equal(journeys[0]!.arriveAt, at("08:35"));
  assert.equal(journeys[1]!.arriveAt, at("09:10"));
});

test("espera en el origen: toma el último ómnibus que llega a tiempo para combinar", () => {
  const [fast] = plan(buildNetwork(CITY), A, D, at("08:00"), always);
  assert.equal(rides(fast!)[0]!.boardAt, at("08:10"));
  assert.equal(fast!.leaveAt, at("08:09"));
});

test("los tramos encajan uno con otro", () => {
  for (const { legs, leaveAt, arriveAt } of plan(buildNetwork(CITY), A, D, at("08:00"), always)) {
    let last = leaveAt;
    for (const leg of legs) {
      const [start, end] = leg.kind === "walk" ? [leg.leaveAt, leg.arriveAt] : [leg.boardAt, leg.alightAt];
      assert.ok(start >= last && end >= start);
      last = end;
    }
    assert.equal(last, arriveAt);
  }
});

test("no ofrece un transbordo que no da el tiempo", () => {
  const data = structuredClone(CITY);
  // El segundo ómnibus pasa apenas un minuto después de que llega el primero.
  data.variants[1]!.trips = [0, 8 * HOUR + 840, 0, 1];
  assert.deepEqual(plan(buildNetwork(data), A, D, at("08:00"), always).map((journey) => linesOf(journey)), [["10"]]);
});

test("respeta los servicios que no corren ese día", () => {
  assert.deepEqual(plan(buildNetwork(CITY), A, D, at("08:00"), () => false), []);
  const asked = new Set<string>();
  plan(buildNetwork(CITY), A, D, at("08:00"), (date, service) => Boolean(asked.add(`${date}/${service}`)));
  assert.ok(asked.has("20261228/0"));
});

test("encuentra viajes de la noche anterior que siguen de madrugada", () => {
  const data = structuredClone(CITY);
  data.variants = [{ id: "n", line: "N", destination: "D", stops: [0, 3], trips: [0, 25 * HOUR, 0, 1] }];
  const [night] = plan(buildNetwork(data), A, D, at("00:30", "2026-12-29"), (date) => date === "20261228");
  assert.equal(rides(night!)[0]!.boardAt, at("01:00", "2026-12-29"));
});

test("otra línea por el mismo tramo se muestra al lado y no como otra opción", () => {
  const data = structuredClone(CITY);
  data.variants = [
    { id: "x", line: "1", destination: "D", stops: [0, 3], trips: [0, 8 * HOUR + 600, 0, 1] },
    { id: "y", line: "2", destination: "D", stops: [0, 3], trips: [0, 8 * HOUR + 720, 0, 1] },
  ];
  const journeys = plan(buildNetwork(data), A, D, at("08:00"), always);
  assert.equal(journeys.length, 1);
  assert.deepEqual(rides(journeys[0]!)[0]!.also, ["2"]);
});

test("cerca, propone ir caminando", () => {
  const journeys = plan(buildNetwork(CITY), A, { lng: -56.195, lat: -34.9 }, at("08:00"), always);
  assert.deepEqual(journeys.map((journey) => journey.rides), [0]);
});

test("los pasos dicen dónde subir y dónde bajar", () => {
  const network = buildNetwork(CITY);
  const journeys = plan(network, A, D, at("08:00"), always);
  const steps = stepsOf(network, journeys[0]!, "Casa");
  assert.deepEqual(steps.map(({ kind }) => kind), ["ride", "ride", "arrive"]);
  assert.equal(steps[0]!.title, "Tomá el 20 a B");
  assert.equal(steps[0]!.detail, "Bajate a las 08:20 en Parada B, la próxima parada");
  assert.match(describeJourney(network, journeys[0]!, ["fastest"]), /^Llega antes\. 26 min, salís a las 08:09 y llegás a las 08:35\. línea 20 y después línea 30\. 1 transbordo/);
  assert.equal(formatDuration(65 * 60_000), "1 h 5 min");
});

test("la red sale igual de la base del teléfono", async () => {
  const data = await plannerData(await loadedDb());
  assert.deepEqual(data.stops, PACKAGE.stops);
  assert.deepEqual(data.profiles, PACKAGE.profiles);
  assert.deepEqual(data.variants, PACKAGE.variants.map(({ shape, ...variant }) => variant));
});
