import test from "node:test";
import assert from "node:assert/strict";
import {
  chronology,
  suggestPeople,
  filterMemories,
  validateDraft,
  when,
  newCount,
  photoPath,
  noticeTarget,
} from "../src/memories.ts";
import { request, sendBell } from "../src/shell.ts";
import { cleanJpeg, shrink } from "../src/images.ts";
import { showMemories } from "../src/ui.ts";

test("Gợi ý tên không dấu, khớp từng phần, kèm đời và bỏ người đã chọn", () => {
  const people = Array.from({ length: 23 }, (_, i) => ({
    id: String(i),
    ho_ten: "Nguyễn Quang Hàn Đào",
    doi: 12,
  }));
  const hits = suggestPeople(people, " QUANG  han ", new Set(["0"]));
  assert.equal(hits.length, 20);
  assert.deepEqual(hits[0], { id: "1", label: "Nguyễn Quang Hàn Đào · Đời 12" });
  assert.equal(suggestPeople(people, "nguy dao", new Set()).length, 20);
  assert.deepEqual(suggestPeople(people, "quang xyz", new Set()), []);
  assert.deepEqual(suggestPeople(people, " ", new Set()), []);
});

test("Tài khoản không có nhà vẫn thấy nút viết ở danh sách trống", (t) => {
  let write;
  globalThis.document = { createElement: () => ({ replaceChildren() {} }) };
  globalThis.location = { hash: "#ky-uc" };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.location;
  });
  const root = {
    querySelector: () => ({
      after(node) {
        write = node;
      },
    }),
    querySelectorAll: () => [{ value: "" }, { value: "" }],
    append() {},
  };
  showMemories(root, [], { user: "demo", names: new Map() });
  assert.equal(write.textContent, "Viết ký ức");
  write.onclick();
  assert.equal(location.hash, "ky-uc/viet");
});

const row = {
  tac_gia: "Đỗ Mẫu",
  tieu_de: "Ngày xưa",
  noi_dung: "",
  nam: 1975,
  thang: null,
  ngay: null,
  khoang: true,
  nguoi_ids: ["p"],
  anh: [],
};
test("Biên niên theo thập niên, năm, ngày và chưa rõ năm", () => {
  const later = { ...row, nam: 1980 };
  const unknown = { ...row, nam: null };
  const dated = { ...row, thang: 3, ngay: 4, khoang: false };
  const groups = chronology([unknown, later, dated, row, { ...row, nam: 1970 }]);
  assert.deepEqual([...groups.keys()], [1970, 1980, null]);
  assert.deepEqual([...groups.get(1970).keys()], [1970, 1975]);
  assert.deepEqual(groups.get(1970).get(1975), [row, dated]);
  assert.equal(when(row), "khoảng 1975");
  assert.equal(when(dated), "4/3/1975");
  assert.equal(when(unknown), "Chưa rõ năm");
});
test("Lọc người gắn tên và tác giả không dấu", () => {
  const names = new Map([["p", "Đặng Thử"]]);
  const rows = [row, { ...row, nguoi_ids: [] }, { ...row, tac_gia: "Khác" }];
  assert.deepEqual(filterMemories(rows, names, " DANG thu ", "do mau"), [row]);
  assert.equal(filterMemories(rows, names, "", "mẫu").length, 2);
  assert.equal(filterMemories(rows, names, "thử", "").length, 2);
});
test("Kiểm giới hạn và ngày lịch", () => {
  const max = {
    ...row,
    tac_gia: "a".repeat(80),
    tieu_de: "b".repeat(160),
    noi_dung: "c".repeat(20000),
    anh: Array(10).fill({ chu_thich: "d".repeat(300) }),
    nguoi_ids: Array.from({ length: 20 }, (_, i) => String(i)),
    nam: 2000,
    thang: 2,
    ngay: 29,
  };
  assert.equal(validateDraft(max), "");
  assert.equal(validateDraft(row), "");
  for (const invalid of [
    { tac_gia: " " },
    { tieu_de: "" },
    { tac_gia: max.tac_gia + "a" },
    { tieu_de: max.tieu_de + "a" },
    { noi_dung: max.noi_dung + "a" },
    { anh: [...max.anh, ...max.anh] },
    { anh: [{ chu_thich: "a".repeat(301) }] },
    { nguoi_ids: [...max.nguoi_ids, "x"] },
    { nam: 1900 },
    { thang: 13 },
    { thang: 0 },
    { thang: 4, ngay: 31 },
    { ngay: 0 },
    { ngay: 1.5 },
    { thang: null },
  ])
    assert.ok(validateDraft({ ...max, ...invalid }), JSON.stringify(Object.keys(invalid)));
});
test("Chỉ đếm sau mốc, chỉ mở liên kết nội bộ hợp lệ", () => {
  const notices = [{ luc: "2025-01-01T07:00:00+07:00" }, { luc: "2025-01-01T00:00:01Z" }];
  assert.equal(newCount(notices, null), 2);
  assert.equal(newCount(notices, "2025-01-01T00:00:00Z"), 1);
  assert.equal(newCount(notices, notices[1].luc), 0);
  assert.ok(noticeTarget("#profile"));
  assert.ok(noticeTarget("#ky-uc/" + crypto.randomUUID()));
  for (const target of ["#ky-uc/viet", "javascript:alert(1)", "https://example.invalid"])
    assert.equal(noticeTarget(target), false);
});
test("Nhận Ký ức và chuông từ khung hiện tại cả khi không có nhà", () => {
  const source = {
    postMessage(data) {
      assert.deepEqual(data, { type: "pha:bell", count: 0 });
    },
  };
  sendBell({ contentWindow: source }, 0);
  for (const action of ["ky-uc", "thong-bao"]) {
    const data = { type: "pha:ui", action };
    const e = { source, origin: "null", data };
    for (const home of [true, false]) assert.equal(request(e, source, home).action, action);
    assert.equal(request(e, {}, true), undefined);
    assert.equal(request({ ...e, origin: "https://example.invalid" }, source, false), undefined);
    assert.equal(request({ ...e, data: { ...data, id: "x" } }, source, true), undefined);
  }
  assert.equal(
    request(
      { source, origin: "null", data: { type: "pha:ui", action: "add", id: "" } },
      source,
      false,
    ),
    undefined,
  );
});
test("Đường dẫn tên ngẫu nhiên dưới uid", () => {
  const uid = crypto.randomUUID();
  const path = photoPath(uid);
  assert.ok(path.startsWith(uid + "/"));
  assert.match(path.slice(uid.length + 1), /^[0-9a-f-]{36}\.jpg$/);
  assert.notEqual(photoPath(uid), path);
  assert.throws(() => photoPath("../other"));
});
test("shrink vẽ lại, bỏ đầu JPEG có APP1 Exif và ảnh vượt 300 KB", async (t) => {
  const header = [255, 216, 255, 224, 0, 4, 1, 2];
  const scan = [255, 218, 0, 2, 0, 255, 217];
  const exif = Uint8Array.from([...header, 255, 225, 0, 8, 69, 120, 105, 102, 0, 0, ...scan]);
  const jpeg = Uint8Array.from([...header, ...scan]);
  assert.equal(cleanJpeg(exif), false);
  assert.equal(cleanJpeg(jpeg), true);
  assert.equal(cleanJpeg(new Uint8Array(300001)), false);
  const bitmap = { width: 2400, height: 1800, close: t.mock.fn() };
  const drawImage = t.mock.fn();
  const outputs = [new Uint8Array(300001), exif, jpeg];
  const canvas = {
    getContext: () => ({ fillRect() {}, drawImage }),
    toBlob(cb, type) {
      assert.equal(type, "image/jpeg");
      cb(new Blob([outputs.shift()], { type }));
    },
  };
  globalThis.createImageBitmap = async () => bitmap;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      return canvas;
    },
  };
  t.after(() => {
    delete globalThis.createImageBitmap;
    delete globalThis.document;
  });
  const result = await shrink(new File([exif], "test.jpg"));
  assert.equal(result.type, "image/jpeg");
  assert.ok(result.size <= 300000);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), jpeg);
  assert.equal(drawImage.mock.callCount(), 3);
  assert.equal(bitmap.close.mock.callCount(), 1);
});
