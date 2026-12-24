/** Números enteros en texto, como en una polilínea codificada: los chicos ocupan una letra. */
export function pack(values: readonly number[]): string {
  let out = "";
  for (const each of values) {
    let value = each < 0 ? ~(each << 1) : each << 1;
    for (; value >= 0x20; value >>= 5) out += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
    out += String.fromCharCode(value + 63);
  }
  return out;
}

export function unpack(text: string): number[] {
  const values: number[] = [];
  for (let at = 0; at < text.length;) {
    let value = 0;
    for (let shift = 0; ; shift += 5) {
      const chunk = text.charCodeAt(at++) - 63;
      value |= (chunk & 0x1f) << shift;
      if (chunk < 0x20) break;
    }
    values.push(value & 1 ? ~(value >> 1) : value >> 1);
  }
  return values;
}
