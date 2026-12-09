import test from "node:test";
import assert from "node:assert/strict";
import { esMontoFacturaValido, normalizarEntradaMonto } from "./facturaMonto.js";

test("el monto conserva solo numeros y dos decimales", () => {
  assert.equal(normalizarEntradaMonto("$ 12,345"), "12.34");
  assert.equal(normalizarEntradaMonto("8.9a7"), "8.97");
  assert.equal(normalizarEntradaMonto(".5"), "0.5");
});

test("valida montos con maximo dos decimales", () => {
  assert.equal(esMontoFacturaValido("12"), true);
  assert.equal(esMontoFacturaValido("12.50"), true);
  assert.equal(esMontoFacturaValido("12.500"), false);
  assert.equal(esMontoFacturaValido(""), false);
});
