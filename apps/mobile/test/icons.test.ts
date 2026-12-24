import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/** Tipo de color de un PNG (byte 25): 4 y 6 llevan transparencia. */
const colorType = (name: string) => readFileSync(new URL(`../assets/brand/${name}`, import.meta.url))[25]!;

test("el ícono de iPhone para teñir no es transparente", () => {
  // Expo rellena lo transparente con blanco, y el dibujo también es blanco: el ícono quedaría liso.
  assert.ok([0, 2].includes(colorType("icon-ios-tinted.png")));
});
