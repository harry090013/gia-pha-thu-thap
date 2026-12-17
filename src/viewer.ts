export type Lock = { salt: string; iv: string; khoa_boc: string; vong: number };

function bytes(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

export async function unlock(lock: Lock, password: string) {
  if (lock.vong !== 600000) throw Error("Ổ khoá không hợp lệ.");
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const wrapping = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(lock.salt), iterations: lock.vong },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["unwrapKey"],
  );
  return crypto.subtle.unwrapKey(
    "raw",
    bytes(lock.khoa_boc),
    wrapping,
    { name: "AES-GCM", iv: bytes(lock.iv) },
    "AES-GCM",
    false,
    ["decrypt"],
  );
}

export function decrypt(block: ArrayBuffer, key: CryptoKey) {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(block, 0, 12) },
    key,
    new Uint8Array(block, 12),
  );
}

export async function presentation(block: ArrayBuffer, key: CryptoKey) {
  const gzip = await decrypt(block, key);
  const stream = new Blob([gzip]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream, { headers: { "Content-Type": "text/html;charset=utf-8" } }).blob();
}

// Gắn khoá với tài khoản và ổ khoá hiện hành để phát hiện lần đổi DEK.
type Saved = { marker: string; key: CryptoKey };
export function keyStore(user: string, value?: Saved | null): Promise<Saved | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("gia-pha-online", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("keys", value === undefined ? "readonly" : "readwrite");
        const store = tx.objectStore("keys");
        const read = value === undefined ? store.get(user) : undefined;
        if (value === null) store.delete(user);
        else if (value) store.put(value, user);
        tx.oncomplete = () => resolve(read?.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
