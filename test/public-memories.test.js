import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { publicClient, publicPhoto, readPublic } from "../src/public-memories.ts";

const origin = "https://demo.invalid";
const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("Khách chỉ đọc bảng sao bằng khoá công khai", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([]));
  assert.deepEqual(await readPublic(publicClient(origin, "anon-demo")), []);
  assert.equal(fetch.mock.callCount(), 1);
  const [input, options] = fetch.mock.calls[0].arguments;
  const url = new URL(input);
  assert.equal(url.origin + url.pathname, origin + "/rest/v1/ky_uc_cong_khai");
  assert.equal(options.method, "GET");
  assert.equal(new Headers(options.headers).get("authorization"), "Bearer anon-demo");
  assert.equal(
    url.searchParams.get("select"),
    "tieu_de,tac_gia,nam,thang,ngay,khoang,luc_dang,noi_dung,anh",
  );
  assert.equal(url.searchParams.get("order"), "nam.asc.nullslast,id.asc");
});

test("Thiếu bảng công khai trả danh sách rỗng, lỗi khác vẫn báo lỗi", async (t) => {
  let code = "PGRST205";
  t.mock.method(globalThis, "fetch", async () => Response.json({ code }, { status: 404 }));
  const client = publicClient(origin, "anon-demo");
  assert.deepEqual(await readPublic(client), []);
  code = "42P01";
  assert.deepEqual(await readPublic(client), []);
  code = "42501";
  await assert.rejects(readPublic(client), { code });
});

test("Ảnh chỉ lấy từ kho công khai", () => {
  const client = publicClient(origin, "anon-demo");
  assert.equal(
    publicPhoto(client, "anh-1.webp"),
    origin + "/storage/v1/object/public/ky-uc-cong-khai/anh-1.webp",
  );
  assert.equal(publicPhoto(client, "../ky-uc/anh.jpg"), undefined);
  assert.equal(publicPhoto(client, "%2e%2e/anh.jpg"), undefined);
});

test("Chặn lập chỉ mục trên mọi đường dẫn và giữ rewrite", () => {
  const config = JSON.parse(read("vercel.json"));
  assert.ok(
    config.headers.some(
      (rule) =>
        rule.source === "/(.*)" &&
        rule.headers.some((h) => h.key === "X-Robots-Tag" && h.value === "noindex, nofollow"),
    ),
  );
  assert.deepEqual(config.rewrites, [{ source: "/(.*)", destination: "/index.html" }]);
  assert.match(read("index.html"), /<meta name="robots" content="noindex,nofollow"/);
  assert.equal(read("public/robots.txt").trim().replaceAll("\r", ""), "User-agent: *\nDisallow: /");
});
