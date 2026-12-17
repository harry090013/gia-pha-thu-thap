import { test } from "node:test";
import assert from "node:assert/strict";
import { openFiles, serve } from "../src/attachments.ts";
import { decrypt } from "../src/viewer.ts";

test("Đệm bản mã, dọn phiên cũ, chỉ gửi tệp hợp lệ tới iframe đang mở", async (t) => {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = new Uint8Array([1, 2, 3, 4]);
  const block = new Uint8Array([
    ...iv,
    ...new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, raw)),
  ]);
  const file = {
    duong_dan: "pha/" + "a".repeat(64) + ".bin",
    kich_thuoc: block.length,
    mime: "image/png",
  };
  const version = { ...file, duong_dan: file.duong_dan.replace("aaa", "bbb"), kem: { a: file } };
  const saved = new Map([["old", new Response()]]);
  const cache = {
    keys: async () => [...saved.keys()].map((url) => ({ url })),
    delete: async (k) => saved.delete(k.url),
    match: async (url) => saved.get(url)?.clone(),
    put: async (url, r) => saved.set(url, r),
  };
  let receive;
  const replies = [];
  const child = {
    postMessage: (data, origin, transfer) => {
      replies.push({ data, transfer });
    },
  };
  const frame = { contentWindow: child };
  Object.assign(globalThis, {
    location: { origin: "https://example.invalid" },
    caches: { open: async () => cache },
    window: {
      addEventListener: (_, fn) => {
        receive = fn;
      },
      removeEventListener: () => {
        receive = null;
      },
    },
  });
  t.after(() => {
    for (const name of ["location", "caches", "window"]) Reflect.deleteProperty(globalThis, name);
  });
  const calls = [];
  const download = async (path) => {
    calls.push(path);
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(block.slice(0, 16));
          c.enqueue(block.slice(16));
          c.close();
        },
      }),
    );
  };
  const load = await openFiles(version, download);
  assert.equal(saved.size, 0);
  const progress = [];
  await load(
    version,
    (b) => decrypt(b, key),
    (p) => progress.push(p),
  );
  assert.deepEqual(progress, [0, 50, 100]);
  const close = serve(frame, version.kem, key, load);
  const request = { source: child, origin: "null", data: { type: "pha:get", assetId: "a" } };
  for (const invalid of [
    { source: {} },
    { origin: "https://example.invalid" },
    { data: null },
    { data: { ...request.data, extra: true } },
    { data: { ...request.data, assetId: "__proto__" } },
    { data: { ...request.data, assetId: "unknown" } },
    { data: { ...request.data, type: "wrong" } },
  ])
    await receive({ ...request, ...invalid });
  assert.equal(replies.length, 0);
  await receive(request);
  assert.deepEqual(calls, [version.duong_dan, file.duong_dan]);
  assert.equal(replies[0].transfer[0], replies[0].data.bytes);
  assert.deepEqual(new Uint8Array(replies[0].data.bytes), raw);
  const reload = await openFiles(version, download);
  for (const f of [version, file])
    assert.deepEqual(new Uint8Array(await reload(f, (b) => decrypt(b, key))), raw);
  assert.equal(calls.length, 2);
  for (const r of saved.values()) assert.deepEqual(new Uint8Array(await r.arrayBuffer()), block);
  close();
  assert.equal(receive, null);
});
