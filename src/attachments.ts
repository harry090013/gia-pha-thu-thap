import { decrypt } from "./viewer.ts";

type FileInfo = { duong_dan: string; kich_thuoc: number };
type Manifest = Record<string, FileInfo & { mime: string }>;
type Edition = FileInfo & { kem: Manifest };

export async function openFiles(version: Edition, download: (path: string) => Promise<Response>) {
  const cache = await globalThis.caches?.open("pha-ma-hoa-v1").catch(() => undefined);
  function address(file: FileInfo) {
    if (
      !/^pha\/[a-f0-9]{64}\.bin$/.test(file.duong_dan) ||
      !Number.isSafeInteger(file.kich_thuoc) ||
      file.kich_thuoc <= 28
    )
      throw Error("Sai thông tin tệp.");
    return new URL("/pha-ma-hoa/" + file.duong_dan, location.origin).href;
  }
  if (cache) {
    const keep = new Set([version, ...Object.values(version.kem)].map(address));
    const keys = await cache.keys().catch(() => []);
    await Promise.all(
      keys.filter((k) => !keep.has(k.url)).map((k) => cache.delete(k).catch(() => false)),
    );
  }
  return async function load<T>(
    file: FileInfo,
    decode: (bytes: ArrayBuffer) => Promise<T>,
    progress?: (n: number) => void,
  ) {
    const url = address(file);
    const hit = await cache?.match(url).catch(() => undefined);
    if (hit) {
      try {
        const bytes = await hit.arrayBuffer();
        if (bytes.byteLength !== file.kich_thuoc) throw Error();
        const result = await decode(bytes);
        progress?.(100);
        return result;
      } catch {
        await cache?.delete(url).catch(() => false);
      }
    }
    const response = await download(file.duong_dan);
    if (!response.ok || !response.body) throw Error("Không tải được tệp.");
    const reader = response.body.getReader();
    const bytes = new Uint8Array(file.kich_thuoc);
    let offset = 0;
    progress?.(0);
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes.set(value, offset);
      offset += value.length;
      progress?.(Math.floor((offset * 100) / bytes.length));
    }
    if (offset !== bytes.length) throw Error("Thiếu dữ liệu.");
    const result = await decode(bytes.buffer);
    await cache?.put(url, new Response(bytes)).catch(() => undefined);
    return result;
  };
}

export function serve(
  frame: HTMLIFrameElement,
  kem: Manifest,
  key: CryptoKey,
  load: Awaited<ReturnType<typeof openFiles>>,
) {
  const busy = new Set<string>();
  let active = true;
  async function receive(event: MessageEvent) {
    const child = frame.contentWindow;
    const msg = event.data;
    if (
      !child ||
      event.source !== child ||
      event.origin !== "null" ||
      !msg ||
      typeof msg !== "object" ||
      Object.keys(msg).length !== 2 ||
      msg.type !== "pha:get" ||
      typeof msg.assetId !== "string" ||
      !Object.hasOwn(kem, msg.assetId) ||
      busy.has(msg.assetId)
    )
      return;
    const assetId = msg.assetId;
    busy.add(assetId);
    try {
      const bytes = await load(kem[assetId], (b) => decrypt(b, key));
      if (active && frame.contentWindow === child)
        child.postMessage({ type: "pha:file", assetId, bytes }, "*", [bytes]);
    } catch {
      if (active && frame.contentWindow === child)
        child.postMessage({ type: "pha:error", assetId }, "*");
    } finally {
      busy.delete(assetId);
    }
  }
  window.addEventListener("message", receive);
  return () => {
    active = false;
    window.removeEventListener("message", receive);
  };
}
