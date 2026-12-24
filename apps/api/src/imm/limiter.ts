/** Reloj inyectable, para probar esperas sin esperar de verdad. */
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Limitador de ventana deslizante: nunca hay más de `max` llamadas en `windowMs`.
 * Los pedidos se atienden en orden de llegada.
 */
export class RateLimiter {
  #sent: number[] = [];
  #queue: Promise<void> = Promise.resolve();
  readonly #max: number;
  readonly #windowMs: number;
  readonly #clock: Clock;
  /** Recibe las llamadas de la ventana después de cada una, para poder guardarlas. */
  onSend: ((sent: readonly number[]) => void) | undefined;

  // El segundo extra cubre la diferencia entre el momento de envío y el de llegada al servidor.
  constructor(max = 10, windowMs = 61_000, clock: Clock = systemClock, sent: readonly number[] = []) {
    this.#max = max;
    this.#windowMs = windowMs;
    this.#clock = clock;
    this.#sent = [...sent];
  }

  acquire(): Promise<void> {
    const turn = this.#queue.then(async () => {
      for (;;) {
        this.#prune();
        if (this.#sent.length < this.#max) break;
        await this.#clock.sleep(this.#sent[0]! + this.#windowMs - this.#clock.now());
      }
      this.#sent.push(this.#clock.now());
      this.onSend?.(this.#sent);
    });
    this.#queue = turn;
    return turn;
  }

  /** Llamadas hechas dentro de la ventana actual. */
  used(): number {
    this.#prune();
    return this.#sent.length;
  }

  #prune(): void {
    const limit = this.#clock.now() - this.#windowMs;
    while (this.#sent.length > 0 && this.#sent[0]! <= limit) this.#sent.shift();
  }
}
