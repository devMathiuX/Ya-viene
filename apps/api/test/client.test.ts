import assert from "node:assert/strict";
import { test } from "node:test";
import { ImmClient, ImmError } from "../src/imm/client.ts";
import { RateLimiter, type Clock } from "../src/imm/limiter.ts";
import { busKey, parseTimestamp } from "../src/imm/types.ts";

const SECRET = "secreto-de-prueba";

function setup(responses: (() => Response)[], lifetime = 300) {
  const state = { time: 0, tokens: 0, calls: 0, sleeps: [] as number[] };
  const clock: Clock = { now: () => state.time, sleep: async (ms) => { state.sleeps.push(ms); state.time += ms; } };
  const client = new ImmClient({
    credentials: { clientId: "id", clientSecret: SECRET },
    clock,
    limiter: new RateLimiter(1_000, 60_000, clock),
    random: () => 0,
    fetch: async (url) => {
      if (String(url).includes("mvdapi-auth")) {
        state.tokens++;
        return Response.json({ access_token: `t${state.tokens}`, expires_in: lifetime });
      }
      return responses[Math.min(state.calls++, responses.length - 1)]!();
    },
  });
  return { client, state };
}

test("reutiliza el token y lo renueva antes de vencer", async () => {
  const { client, state } = setup([() => Response.json([])]);
  await Promise.all([client.getJson("/buses"), client.getJson("/buses")]);
  state.time = 269_000;
  await client.getJson("/buses");
  assert.equal(state.tokens, 1);
  state.time = 270_000;
  await client.getJson("/buses");
  assert.equal(state.tokens, 2);
});

test("ante 429 espera cada vez más, respeta retry-after y se rinde", async () => {
  const { client, state } = setup([() => new Response(null, { status: 429 })]);
  await assert.rejects(client.get("/buses"), (e) => e instanceof ImmError && e.status === 429);
  assert.equal(state.calls, 4);
  assert.deepEqual(state.sleeps, [1_000, 2_000, 4_000]);

  const other = setup([() => new Response(null, { status: 429, headers: { "retry-after": "20" } }), () => Response.json([])]);
  await other.client.get("/buses");
  assert.deepEqual(other.state.sleeps, [20_000]);
});

test("no reintenta un 403 y renueva el token una sola vez ante 401", async () => {
  const forbidden = setup([() => new Response(null, { status: 403 })]);
  await assert.rejects(forbidden.client.get("/buses"));
  assert.equal(forbidden.state.calls, 1);

  const expired = setup([() => new Response(null, { status: 401 })]);
  await assert.rejects(expired.client.get("/buses"));
  assert.equal(expired.state.calls, 2);
  assert.equal(expired.state.tokens, 2);
});

test("los errores no muestran el secreto", async () => {
  const client = new ImmClient({
    credentials: { clientId: "id", clientSecret: SECRET },
    fetch: async () => new Response(`eco ${SECRET}`, { status: 400 }),
  });
  await assert.rejects(client.get("/buses"), (e: Error) => !JSON.stringify([e.message, e.stack]).includes(SECRET));
});

test("normaliza identificadores y fechas de la API", () => {
  assert.equal(busKey("bus:50:680"), "50:680");
  assert.equal(busKey("50:680"), "50:680");
  const expected = Date.UTC(2026, 11, 3, 14, 54, 25);
  for (const raw of ["2026-12-03T11:54:25-03:00", "2026-12-03T11:54:25-03", "2026-12-03T14:54:25Z", "2026-12-03T14:54:25"]) {
    assert.equal(parseTimestamp(raw), expected, raw);
  }
});
