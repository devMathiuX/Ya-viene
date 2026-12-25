const ATTEMPTS = 4;
const RETRY_MS = 3_000;

/** Baja y lee una dirección. Los sitios de la Intendencia a veces no contestan: una falla suelta no puede perder todo. */
export async function download<T>(fetcher: typeof fetch, url: string, timeoutMs: number, read: (response: Response) => Promise<T>, retryMs = RETRY_MS): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await read(response);
    } catch (error) {
      if (attempt === ATTEMPTS) {
        const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
        throw new Error(`${new URL(url).hostname}: ${describe(cause)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * retryMs));
    }
  }
}

/** Cuando fallan todas las direcciones de un sitio, el mensaje viene vacío y el motivo está en cada intento. */
function describe(cause: unknown): string {
  if (cause instanceof AggregateError) return cause.errors.map((error) => (error instanceof Error ? error.message : "falló")).join(", ");
  return cause instanceof Error ? cause.message : "falló";
}
