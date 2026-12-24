/** Recorre un CSV sin cargar todas las filas en memoria. Admite comillas, comas y saltos dentro de un campo. */
export function* rows(text: string): Generator<string[]> {
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const line = text.slice(at, text[end - 1] === "\r" ? end - 1 : end);
    if (!line.includes('"')) {
      at = end + 1;
      if (line) yield line.split(",");
      continue;
    }
    const fields: string[] = [];
    let field = "";
    let quoted = false;
    for (; at <= text.length; at++) {
      const char = text[at];
      if (quoted) {
        if (char === undefined) throw new Error("CSV con comillas sin cerrar");
        if (char !== '"') field += char;
        else if (text[at + 1] === '"') { field += '"'; at++; }
        else quoted = false;
      } else if (char === '"') quoted = true;
      else if (char === ",") { fields.push(field); field = ""; }
      else if (char === "\n" || char === undefined) { fields.push(field); at++; break; }
      else if (char !== "\r") field += char;
    }
    yield fields;
  }
}

/** Recorre un CSV entregando una función que lee cada columna por nombre. */
export function* records(text: string): Generator<(column: string) => string> {
  let columns: Map<string, number> | undefined;
  for (const row of rows(text)) {
    if (!columns) {
      columns = new Map(row.map((name, i) => [name.trim(), i]));
      continue;
    }
    const index = columns;
    yield (column) => {
      const i = index.get(column);
      return i === undefined ? "" : (row[i] ?? "").trim();
    };
  }
}
