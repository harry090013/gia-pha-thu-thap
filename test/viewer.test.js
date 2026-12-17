import { test } from "node:test";
import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes, createCipheriv } from "node:crypto";
import { gzipSync } from "node:zlib";
import { presentation, unlock } from "../src/viewer.ts";

function encrypt(input, key, iv) {
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([cipher.update(input), cipher.final(), cipher.getAuthTag()]);
}

test("Mở ổ khoá, kiểm tra thẻ GCM và giải nén HTML", async () => {
  const password = randomBytes(16).toString("hex");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const dek = randomBytes(32);
  const vong = 600000;
  const wrapped = encrypt(dek, pbkdf2Sync(password, salt, vong, 32, "sha256"), iv);
  const lock = {
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    khoa_boc: wrapped.toString("base64"),
    vong,
  };
  const key = await unlock(lock, password);
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey("raw", key));
  await assert.rejects(unlock(lock, password + "!"));
  const html = "<p>Gia phả mẫu</p>";
  const nonce = randomBytes(12);
  const block = Uint8Array.from(Buffer.concat([nonce, encrypt(gzipSync(html), dek, nonce)]));
  const blob = await presentation(block.buffer, structuredClone(key));
  assert.equal(await blob.text(), html);
  assert.match(blob.type, /^text\/html/);
  block[12] ^= 1;
  await assert.rejects(presentation(block.buffer, key));
});
