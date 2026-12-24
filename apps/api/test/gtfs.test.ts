import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { departureTime, localDate, parseGtfsTime, ServiceCalendar } from "../src/gtfs/calendar.ts";
import { rows } from "../src/gtfs/csv.ts";
import { Feed } from "../src/gtfs/feed.ts";

export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const packed = deflateRawSync(raw);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from("PK\x03\x04"), common, Buffer.from(name), packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00"), common, tail, Buffer.from(name)]));
    parts.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

test("CSV con comillas, BOM y fin de línea de Windows", () => {
  assert.deepEqual([...rows('\ufeffa,b\r\n"uno, ""dos""",3\r\n\r\nx,')], [["a", "b"], ['uno, "dos"', "3"], ["x", ""]]);
});

test("horas posteriores a la medianoche", () => {
  assert.equal(parseGtfsTime("25:10:00"), 90_600);
  assert.ok(Number.isNaN(parseGtfsTime("")));
  // 00:20 del jueves en Uruguay todavía puede tener viajes del miércoles.
  const at = Date.parse("2026-12-24T00:20:00-03:00");
  assert.equal(localDate(at), "20261224");
  const calendar = new ServiceCalendar(new Map());
  assert.deepEqual(calendar.serviceDates(at), ["20261224", "20261223"]);
  assert.equal(departureTime("23:50", at), Date.parse("2026-12-23T23:50:00-03:00"));
  assert.equal(departureTime("00:30", at), Date.parse("2026-12-24T00:30:00-03:00"));
});

test("un feriado reemplaza al servicio del día", () => {
  const always = { start: "20261201", end: "20261231" };
  const calendar = new ServiceCalendar(
    new Map([
      ["habil", { days: [true, true, true, true, true, false, false], ...always }],
      ["domingo", { days: [false, false, false, false, false, false, true], ...always }],
    ]),
    new Map<string, Map<string, 1 | 2>>([["habil", new Map([["20261225", 2 as const]])], ["domingo", new Map([["20261225", 1 as const]])]]),
  );
  assert.equal(calendar.runs("habil", "20261224"), true);
  assert.equal(calendar.runs("habil", "20261225"), false);
  assert.equal(calendar.runs("domingo", "20261225"), true);
  assert.equal(calendar.runs("domingo", "20261227"), true);
  assert.equal(calendar.runs("habil", "20270104"), false);
});

test("lee un GTFS comprimido", () => {
  const feed = new Feed(zip({
    "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nh,1,1,1,1,1,0,0,20261221,20270121\n",
    "routes.txt": "route_id,route_short_name\nr,158\n",
    "stops.txt": 'stop_id,stop_name,stop_lat,stop_lon\n1,"San Martín, y Vilardebó",-34.87,-56.18\n',
    "trips.txt": "route_id,service_id,trip_id,shape_id\nr,h,v,3927\n",
    "shapes.txt": "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n3927,-34.88,-56.18,2\n3927,-34.87,-56.18,1\n",
    "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nv,24:05:00,24:05:00,1,1\n",
  }));
  assert.equal(feed.lineByShape().get("3927"), "158");
  assert.equal(feed.hasCalendarDates, false);
  assert.deepEqual(feed.shapes(new Set(["3927"])).get("3927"), [[-56.18, -34.87], [-56.18, -34.88]]);
  assert.equal(feed.stopTimes(new Set(["v"])).get("v")![0]!.arrival, 86_700);
});
