import assert from "node:assert/strict";
import { test } from "node:test";
import { RateLimiter, type Clock } from "../src/imm/limiter.ts";

export function fakeClock(start = 0): Clock & { time: number } {
  return {
    time: start,
    now() { return this.time; },
    async sleep(ms) { this.time += ms; },
  };
}

test("nunca hay más de 10 llamadas en cualquier ventana de un minuto", async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(10, 60_000, clock);
  const sent: number[] = [];
  await Promise.all(Array.from({ length: 45 }, async () => { await limiter.acquire(); sent.push(clock.now()); }));
  for (const start of sent) {
    assert.ok(sent.filter((at) => at >= start && at < start + 60_000).length <= 10);
  }
  assert.equal(sent.at(-1), 240_000);
});

test("used() olvida las llamadas viejas", async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter(10, 60_000, clock);
  await limiter.acquire();
  assert.equal(limiter.used(), 1);
  clock.time = 60_000;
  assert.equal(limiter.used(), 0);
});
