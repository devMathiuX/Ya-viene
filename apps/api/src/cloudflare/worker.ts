/** Entrada de Cloudflare Workers. Todo pasa por una única instancia de `Backend`. Ver docs/publicar.md. */
import { Backend, type Env as BackendEnv } from "./backend.ts";

export { Backend };

interface Env extends BackendEnv {
  BACKEND: {
    idFromName(name: string): unknown;
    get(id: unknown, options: { locationHint: string }): { fetch(request: Request | string): Promise<Response> };
  };
}

const ROUTES = /^\/(health|v1\/(stops\/[^/]+\/arrivals|lines\/[^/]+\/vehicles|static\/[^/]+))$/;

function backend(env: Env) {
  return env.BACKEND.get(env.BACKEND.idFromName("unico"), { locationHint: "enam" });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Lo que no existe no gasta el cupo del objeto.
    if (request.method !== "GET" || !ROUTES.test(new URL(request.url).pathname)) return Response.json({ error: "No existe" }, { status: 404 });
    try {
      return await backend(env).fetch(request);
    } catch {
      // Por ejemplo, el cupo diario agotado. La app sigue con los horarios guardados.
      return Response.json({ error: "Servidor no disponible" }, { status: 503, headers: { "retry-after": "60" } });
    }
  },

  /** Vuelve a poner en marcha las consultas si la alarma se perdió. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await backend(env).fetch("https://backend/health");
  },
};
