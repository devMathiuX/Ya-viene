import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateEta, recentPace, type Fix, type Profile } from "../src/arrivals/estimate.ts";
import { locateBus, locateStops, Path, type LngLat } from "../src/arrivals/path.ts";
import { compare, crossingTime, summarize, verdict, type LogRow, type VariantInfo } from "../src/fase0/comparar.ts";

// Un recorrido recto hacia el sur: 0,01 grados son 1.112 metros.
const straight = new Path([[-56.18, -34.86], [-56.18, -34.9]]);
// Ida y vuelta por la misma calle.
const roundTrip = new Path([[-56.18, -34.86], [-56.18, -34.88], [-56.18, -34.86]]);
const profile: Profile = { along: [0, 1000, 2000, 3000], seconds: [0, 200, 400, 600] };

test("proyecta sobre el recorrido y descarta lo que queda lejos", () => {
  const along = locateBus(straight, [-56.1801, -34.87]);
  assert.ok(along !== undefined && Math.abs(along - 1112) < 5);
  assert.equal(locateBus(straight, [-56.17, -34.87]), undefined);
});

test("en una calle repetida elige la pasada según el avance", () => {
  const point: LngLat = [-56.18, -34.87];
  assert.ok(Math.abs(locateBus(roundTrip, point, 900)! - 1112) < 5);
  assert.ok(Math.abs(locateBus(roundTrip, point, 3000)! - 3336) < 5);
  const stops = locateStops(roundTrip, [[-56.18, -34.875], [-56.18, -34.87]])!;
  assert.ok(stops[1]! > stops[0]!);
  assert.equal(locateStops(roundTrip, [[-56.1, -34.8]]), undefined);
});

test("estima con el horario teórico y descuenta la edad de la posición", () => {
  assert.equal(estimateEta(profile, 2000, [{ at: 0, along: 1000 }], 0), 200);
  assert.equal(estimateEta(profile, 2000, [{ at: 0, along: 1000 }], 30_000), 170);
});

test("no estima si el ómnibus ya pasó o la posición es vieja", () => {
  assert.equal(estimateEta(profile, 1000, [{ at: 0, along: 1100 }], 0), undefined);
  assert.equal(estimateEta(profile, 2000, [{ at: 0, along: 1000 }], 90_001), undefined);
  assert.equal(estimateEta(profile, 2000, [], 0), undefined);
});

test("corrige según la velocidad reciente, con límite", () => {
  const slow: Fix[] = [{ at: 0, along: 0 }, { at: 360_000, along: 900 }];
  assert.equal(recentPace(profile, slow), 1.5);
  const stuck: Fix[] = [{ at: 0, along: 500 }, { at: 360_000, along: 510 }];
  assert.equal(recentPace(profile, stuck), 1.5);
  assert.equal(recentPace(profile, [{ at: 0, along: 0 }]), 1);
});

test("fija la hora de paso solo si las posiciones la rodean de cerca", () => {
  assert.equal(crossingTime([{ at: 0, along: 900 }, { at: 10_000, along: 1100 }], 1000), 5_000);
  assert.equal(crossingTime([{ at: 0, along: 900 }, { at: 600_000, along: 1100 }], 1000), undefined);
  assert.equal(crossingTime([{ at: 0, along: 900 }], 1000), undefined);
});

test("compara anuncios contra el paso real", () => {
  // Un ómnibus a 5 m/s, exactamente su horario, durante 14 minutos; el registro sigue 40.
  const rows: LogRow[] = [];
  const start = Date.UTC(2026, 11, 28, 12);
  const variants = new Map<string, VariantInfo>([["1", {
    path: straight, stopAlong: 3000, profile: () => ({ along: [0, 4448], seconds: [0, 4448 / 5] }),
  }]]);
  for (let s = 0; s <= 2_400; s += 15) {
    const at = start + s * 1000;
    if (s <= 840) {
      const lat = -34.86 - (s * 5) / 111_195;
      rows.push({ kind: "buses", at: at + 5_000, buses: [{
        busId: "bus:50:1", timestamp: new Date(at).toISOString(), line: "158", lineVariantId: 1,
        location: { type: "Point", coordinates: [-56.18, lat] },
      }] });
    } else rows.push({ kind: "buses", at, buses: [] });
    // La Intendencia anuncia un minuto menos de lo real.
    if (s <= 500) rows.push({ kind: "upcoming", at, buses: [{ busId: "50:1", line: "158", lineVariantId: 1, eta: 600 - s - 60, distance: 3000 - s * 5 }] });
  }
  rows.push({ kind: "upcoming", at: start + 2_400_000, buses: [{ busId: "50:9", line: "158", lineVariantId: 1, eta: 0, distance: 18_425 }] });
  const result = compare(rows, variants);
  assert.equal(result.arrivals, 1);
  assert.equal(result.emptyEta, 1);
  assert.equal(result.ageS.median, 5);
  const official = summarize(result.predictions.filter((p) => p.source === "intendencia"));
  const own = summarize(result.predictions.filter((p) => p.source === "propio"));
  assert.ok(Math.abs(official.medianaMin! - 1) < 0.02);
  assert.ok(official.sesgoMin! > 0);
  assert.ok(own.medianaMin! < 0.02);
  assert.equal(own.arribos, 1);
  assert.equal(verdict(own), "muestra insuficiente");
  assert.equal(verdict({ ...own, arribos: 30 }), "cumple");
  assert.equal(verdict({ ...own, arribos: 30, medianaMin: 2.1 }), "no cumple");
});
