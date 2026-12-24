import { crc32, deflateRawSync } from "node:zlib";
import type { StaticPackage } from "@ya-viene/shared";
import { encodePolyline } from "@ya-viene/shared";
import type { Clock } from "../src/imm/limiter.ts";
import type { Vehicle } from "../src/imm/types.ts";

/** Reloj virtual: `advance` despierta en orden a quienes duermen, sin esperar de verdad. */
export class VirtualClock implements Clock {
  #now: number;
  #sleepers: { at: number; wake: () => void }[] = [];

  constructor(now: number) {
    this.#now = now;
  }

  now(): number {
    return this.#now;
  }

  sleep(ms: number): Promise<void> {
    return new Promise((wake) => this.#sleepers.push({ at: this.#now + Math.max(0, ms), wake }));
  }

  async advance(ms: number): Promise<void> {
    const end = this.#now + ms;
    for (;;) {
      await new Promise((resolve) => setImmediate(resolve));
      const next = this.#sleepers.sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > end) break;
      this.#sleepers.shift();
      this.#now = Math.max(this.#now, next.at);
      next.wake();
    }
    this.#now = end;
  }
}

export const local = (text: string) => Date.parse(`${text}-03:00`);

/** 0,01 grados de latitud son 1.112 metros. */
const STEP = 0.01;
export const pointAt = (meters: number): [number, number] => [-56.18, -34.86 - meters / 111_195];

/**
 * Línea 158, variante 1: cinco paradas (100 a 104) hacia el sur, cada 1.112 m y 200 s.
 * Sale a las 10:00, 10:30 y 24:10 los hábiles, y a las 11:00 los domingos.
 */
export function smallPackage(days: Record<string, number[]> = { "20261228": [0], "20261229": [0] }, special: StaticPackage["special"] = {}): StaticPackage {
  const stops = [0, 1, 2, 3, 4].map((i) => ({ id: String(100 + i), name: `Parada ${i}`, lng: -56.18, lat: Math.round((-34.86 - i * STEP) * 1e5) / 1e5 }));
  return {
    format: 2, source: "open-data", generatedAt: local("2026-12-28T00:00:00"), stops,
    variants: [{
      id: "1", line: "158", destination: "Centro", stops: [0, 1, 2, 3, 4],
      shape: encodePolyline(stops.map((stop) => [stop.lng, stop.lat] as const)),
      trips: [0, 36_000, 0, 0, 0, 37_800, 0, 0, 0, 87_000, 0, 0, 1, 39_600, 0, 0],
    }],
    profiles: [[200, 200, 200, 200]], days, special,
  };
}

export function vehicle(meters: number, now: number, departure = "10:00", id = "bus:50:1"): Vehicle {
  return { busId: id, timestamp: new Date(now).toISOString(), line: "158", lineVariantId: 1, frecuency: departure, location: { type: "Point", coordinates: pointAt(meters) } };
}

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
