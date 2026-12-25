export type LngLat = readonly [number, number];

const METERS_PER_DEGREE = 111_195;

export function distanceM(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot(x, b[1] - a[1]) * METERS_PER_DEGREE;
}

export interface Projection {
  /** Metros recorridos desde el inicio. */
  along: number;
  /** Metros entre el punto y el recorrido. */
  offset: number;
}

/** Un recorrido con la distancia acumulada en cada vértice. */
export class Path {
  readonly points: LngLat[];
  readonly #along: number[];

  constructor(points: LngLat[]) {
    if (points.length < 2) throw new Error("Un recorrido necesita al menos dos puntos");
    this.points = points;
    this.#along = [0];
    for (let i = 1; i < points.length; i++) {
      this.#along.push(this.#along[i - 1]! + distanceM(points[i - 1]!, points[i]!));
    }
  }

  get length(): number {
    return this.#along.at(-1)!;
  }

  /** Punto que está a `along` metros del inicio. */
  pointAt(along: number): LngLat {
    let i = 1;
    while (i < this.points.length - 1 && this.#along[i]! < along) i++;
    const [a, b] = [this.points[i - 1]!, this.points[i]!];
    const length = this.#along[i]! - this.#along[i - 1]!;
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, (along - this.#along[i - 1]!) / length));
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }

  /** La parte del recorrido entre dos distancias. */
  slice(from: number, to: number): LngLat[] {
    return [this.pointAt(from), ...this.points.filter((_, i) => this.#along[i]! > from && this.#along[i]! < to), this.pointAt(to)];
  }

  /**
   * Todas las pasadas del recorrido a menos de `maxOffset` del punto, en orden.
   * Un recorrido puede pasar dos veces por la misma calle, por eso no alcanza con la más cercana.
   */
  passes(point: LngLat, maxOffset: number): Projection[] {
    const found: Projection[] = [];
    let current: Projection | undefined;
    for (let i = 0; i < this.points.length - 1; i++) {
      const hit = this.#onSegment(point, i);
      if (hit.offset <= maxOffset) {
        // Ida y vuelta por la misma calle: dos puntos cercanos entre sí pero lejanos sobre el recorrido.
        if (current && hit.along - current.along > 3 * maxOffset) {
          found.push(current);
          current = undefined;
        }
        if (!current || hit.offset < current.offset) current = hit;
      } else if (current) {
        found.push(current);
        current = undefined;
      }
    }
    if (current) found.push(current);
    return found;
  }

  /** Como `passes`, pero con el punto más cercano de cada tramo: sirve cuando el recorrido da vueltas cerca de una parada. */
  hits(point: LngLat, maxOffset: number): Projection[] {
    const found: Projection[] = [];
    for (let i = 0; i < this.points.length - 1; i++) {
      const hit = this.#onSegment(point, i);
      if (hit.offset <= maxOffset) found.push(hit);
    }
    return found;
  }

  #onSegment(p: LngLat, i: number): Projection {
    const a = this.points[i]!;
    const b = this.points[i + 1]!;
    const scale = Math.cos((p[1] * Math.PI) / 180);
    const dx = (b[0] - a[0]) * scale;
    const dy = b[1] - a[1];
    const px = (p[0] - a[0]) * scale;
    const py = p[1] - a[1];
    const squared = dx * dx + dy * dy;
    const t = squared === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / squared));
    return {
      along: this.#along[i]! + t * (this.#along[i + 1]! - this.#along[i]!),
      offset: Math.hypot(px - t * dx, py - t * dy) * METERS_PER_DEGREE,
    };
  }
}

/**
 * Ubica las paradas de un viaje sobre su recorrido, respetando el orden. `undefined` si alguna queda afuera.
 * Las terminales admiten más desvío: en los datos del STM algunas están a una cuadra del trazo.
 */
export function locateStops(path: Path, stops: LngLat[], maxOffset = 80, maxTerminalOffset = 250): number[] | undefined {
  // Programación dinámica: entre todas las pasadas posibles, la secuencia creciente con menor desvío total.
  let options: { along: number; cost: number; chain: number[] }[] = [{ along: 0, cost: 0, chain: [] }];
  for (const [i, stop] of stops.entries()) {
    const next: typeof options = [];
    const passes = path.passes(stop, maxOffset);
    const terminal = i === 0 || i === stops.length - 1;
    for (const pass of passes.length === 0 && terminal ? path.passes(stop, maxTerminalOffset) : passes) {
      let best: (typeof options)[number] | undefined;
      for (const previous of options) {
        if (previous.along <= pass.along + 1 && (!best || previous.cost < best.cost)) best = previous;
      }
      if (best) next.push({ along: pass.along, cost: best.cost + pass.offset, chain: [...best.chain, pass.along] });
    }
    if (next.length === 0) return undefined;
    options = next;
  }
  return options.reduce((a, b) => (b.cost < a.cost ? b : a)).chain;
}

/**
 * Posición de un ómnibus sobre el recorrido. Con una posición previa elige la pasada
 * coherente con el avance; sin ella, la más cercana.
 */
export function locateBus(path: Path, point: LngLat, previous?: number, maxOffset = 80): number | undefined {
  const passes = path.passes(point, maxOffset);
  if (passes.length === 0) return undefined;
  if (previous !== undefined) {
    const ahead = passes.filter((p) => p.along >= previous - 100 && p.along <= previous + 2_500);
    if (ahead.length > 0) return ahead.reduce((a, b) => (Math.abs(b.along - previous) < Math.abs(a.along - previous) ? b : a)).along;
  }
  return passes.reduce((a, b) => (b.offset < a.offset ? b : a)).along;
}
