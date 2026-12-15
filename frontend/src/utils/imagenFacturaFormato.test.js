import test from "node:test";
import assert from "node:assert/strict";
import { detectarFormatoEnBytes, detectarFormatoImagen } from "./imagenFacturaFormato.js";

const bytes = (...values) => new Uint8Array(values);
const ascii = (value) => new TextEncoder().encode(value);

test("detecta JPEG, PNG y WEBP por firma aunque el MIME sea incorrecto", async () => {
  assert.equal(detectarFormatoEnBytes(bytes(0xff, 0xd8, 0xff, 0x00)).mimeType, "image/jpeg");
  assert.equal(
    detectarFormatoEnBytes(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)).mimeType,
    "image/png",
  );
  assert.equal(detectarFormatoEnBytes(ascii("RIFF0000WEBPdata")).mimeType, "image/webp");

  const sinMime = new Blob([bytes(0xff, 0xd8, 0xff, 0x00)], { type: "" });
  assert.equal((await detectarFormatoImagen(sinMime)).mimeType, "image/jpeg");
  const mimeIncorrecto = new Blob([ascii("RIFF0000WEBPdata")], { type: "application/pdf" });
  assert.equal((await detectarFormatoImagen(mimeIncorrecto)).mimeType, "image/webp");
});

test("detecta HEIC y HEIF mediante las marcas ISO BMFF", () => {
  assert.equal(detectarFormatoEnBytes(ascii("0000ftypheic0000")).mimeType, "image/heic");
  assert.equal(detectarFormatoEnBytes(ascii("0000ftypmif10000")).mimeType, "image/heif");
});

test("rechaza contenido corrupto que no posee una firma admitida", () => {
  assert.equal(detectarFormatoEnBytes(ascii("esto no es una imagen")), null);
  assert.equal(detectarFormatoEnBytes(new Uint8Array()), null);
});
