import { inflateRawSync } from "node:zlib";

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const MAX_ENTRY_BYTES = 480 * 1024 * 1024;

/**
 * Lector mínimo de ZIP. Alcanza para el GTFS (sin cifrado ni ZIP64) y evita una dependencia.
 */
export class ZipReader {
  readonly #data: Buffer;
  readonly #entries = new Map<string, { method: number; packed: number; size: number; offset: number }>();

  constructor(data: Buffer) {
    this.#data = data;
    let end = data.length - 22;
    while (end >= 0 && data.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
    if (end < 0) throw new Error("El archivo no es un ZIP válido");
    const count = data.readUInt16LE(end + 10);
    let at = data.readUInt32LE(end + 16);
    for (let i = 0; i < count; i++) {
      if (data.readUInt32LE(at) !== DIRECTORY_ENTRY) throw new Error("Índice de ZIP dañado");
      const nameLength = data.readUInt16LE(at + 28);
      const name = data.toString("utf8", at + 46, at + 46 + nameLength);
      this.#entries.set(name, {
        method: data.readUInt16LE(at + 10),
        packed: data.readUInt32LE(at + 20),
        size: data.readUInt32LE(at + 24),
        offset: data.readUInt32LE(at + 42),
      });
      at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    }
  }

  names(): string[] {
    return [...this.#entries.keys()];
  }

  text(name: string): string | undefined {
    const entry = this.#entries.get(name);
    if (!entry) return undefined;
    if (entry.size > MAX_ENTRY_BYTES) throw new Error(`${name} es demasiado grande`);
    const start = entry.offset + 30 + this.#data.readUInt16LE(entry.offset + 26) + this.#data.readUInt16LE(entry.offset + 28);
    const packed = this.#data.subarray(start, start + entry.packed);
    if (entry.method === 0) return packed.toString("utf8");
    if (entry.method !== 8) throw new Error(`${name}: compresión no admitida`);
    return inflateRawSync(packed, { maxOutputLength: MAX_ENTRY_BYTES }).toString("utf8");
  }
}
