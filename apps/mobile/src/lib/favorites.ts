/** Una parada guardada: entera o solo algunas de sus líneas. */
export interface Favorite {
  stopId: string;
  /** Se guarda para mostrarla aun sin los datos de paradas. */
  stopName: string;
  /** `undefined`: toda la parada. */
  lines?: string[];
}

export function parseFavorites(text: string | null): Favorite[] {
  if (!text) return [];
  try {
    const list: unknown = JSON.parse(text);
    if (!Array.isArray(list)) return [];
    return list.filter((item): item is Favorite =>
      typeof item?.stopId === "string" && typeof item.stopName === "string" && (item.lines === undefined || (Array.isArray(item.lines) && item.lines.length > 0)));
  } catch {
    return [];
  }
}

export function isFavorite(list: Favorite[], stopId: string, line?: string): boolean {
  const found = list.find((item) => item.stopId === stopId);
  if (!found) return false;
  return line === undefined ? found.lines === undefined : found.lines?.includes(line) === true;
}

/** Guardar la parada entera reemplaza a sus líneas sueltas; elegir una línea la achica a esa línea. */
export function toggleFavorite(list: Favorite[], stopId: string, stopName: string, line?: string): Favorite[] {
  const at = list.findIndex((item) => item.stopId === stopId);
  const current = list[at];
  let next: Favorite | undefined;
  if (line === undefined) next = current && !current.lines ? undefined : { stopId, stopName };
  else {
    const lines = current?.lines?.includes(line) ? current.lines.filter((other) => other !== line) : [...(current?.lines ?? []), line];
    next = lines.length > 0 ? { stopId, stopName, lines } : undefined;
  }
  if (!current) return next ? [...list, next] : list;
  return list.flatMap((item, i) => (i !== at ? [item] : next ? [next] : []));
}
