import test from "node:test";
import assert from "node:assert/strict";
import {
  loginEmail,
  empty,
  progress,
  changes,
  overlay,
  withPhone,
  parseDate,
  imageSize,
} from "../src/model.ts";

const person = { ...empty, id: "demo", nha_id: "a", doi: 12, ho_ten: "Người mẫu" };
test("Tên đăng nhập thành email nội bộ", () => {
  assert.equal(loginEmail("  Nha-Thu.01 "), "nha-thu.01@gia-pha.local");
  for (const invalid of ["", "a@b.com", "nhà tôi", "a..b"])
    assert.throws(() => loginEmail(invalid));
});
test("Không tính mục mai táng cho người còn sống, chưa rõ không tính đủ", () => {
  const result = progress({
    ...person,
    trang_thai: "con_song",
    ten_thuong_goi: " ",
    nam_sinh: 1980,
  });
  assert.equal(result.total, 12);
  assert.equal(result.done, 3);
  assert.ok(result.missing.includes("gioi_tinh"));
  assert.ok(result.missing.includes("ten_thuong_goi"));
});
test("Ảnh mộ tính một mục, năm sinh và ngày sinh không tính hai lần", () => {
  const p = { ...person, trang_thai: "da_mat", nam_sinh: 1980, ngay_sinh: parseDate("1980") };
  assert.equal(progress(p).total, 17);
  assert.equal(progress(p).done, 3);
  assert.equal(progress({ ...p, anh_mo: ["a", "b", "c"] }).done, 4);
});
test("Chỉ chèn mục đổi, không ghi id hay nhà, giữ null và dữ liệu gốc", () => {
  assert.deepEqual(changes(person, { ...person, id: "b", doi: 15, nha_id: "b" }), []);
  assert.deepEqual(changes(person, { ...person, ten_thuong_goi: "Mẫu" }), [
    { nguoi_id: "demo", muc: "ten_thuong_goi", gia_tri_cu: null, gia_tri_moi: "Mẫu" },
  ]);
  assert.equal(person.ten_thuong_goi, null);
});
test("Ghép đúng thứ tự các lần lưu và bỏ qua trigger thêm mới", () => {
  const map = overlay(
    [person],
    ["them_nguoi", "ho_ten", "ho_ten", "doi"].map((muc, i) => ({
      nguoi_id: "demo",
      muc,
      gia_tri_moi: String(i),
    })),
  );
  const current = map.get("demo");
  assert.equal(current.doi, 12);
  assert.equal(current.ho_ten, "2");
  assert.equal(changes(current, person)[0].gia_tri_cu, "2");
  assert.equal(person.ho_ten, "Người mẫu");
});
test("Sửa điện thoại giữ các liên hệ khác và quyền riêng tư", () => {
  const extra = { loai: "social", giaTri: "demo", uuTien: "Chưa chọn", riengTu: true };
  const p = { ...person, lien_he: [extra, { ...extra, loai: "phone", giaTri: "000" }] };
  assert.deepEqual(withPhone(p, "001"), [extra, { ...p.lien_he[1], giaTri: "001" }]);
  assert.deepEqual(withPhone(p, ""), [extra]);
});
test("Giữ năm lẻ, ngày nhuận dương lịch, ngày giỗ không năm", () => {
  assert.equal(parseDate("1980").nam, 1980);
  assert.equal(parseDate("29/2/2000").ngay, 29);
  assert.equal(parseDate("30/2", true, true).nhuan, true);
  assert.throws(() => parseDate("29/2/1900"));
  assert.throws(() => parseDate("31/7", true));
});
test("Thu nhỏ ảnh ngang, dọc, không phóng to hay làm chiều nhỏ thành 0", () => {
  assert.deepEqual(imageSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(imageSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(imageSize(100, 80), { width: 100, height: 80 });
  assert.deepEqual(imageSize(1, 5000, 400), { width: 1, height: 400 });
  assert.throws(() => imageSize(0, 100));
});

test("D13-8 giữ riêng nơi thường trú, năm mất và album sau khi nhận lại đề xuất", () => {
  const before = { ...person, trang_thai: "da_mat", que_quan: "Quê gốc" };
  const after = {
    ...before,
    noi_thuong_tru: "Huế",
    ngay_mat: parseDate("1/6/2026"),
    ngay_mat_am: parseDate("16/4/2026", true),
    nam_mat: 2026,
    album: Array.from({ length: 10 }, (_, i) => "a/" + i + ".jpg"),
  };
  const rows = changes(before, after);
  assert.deepEqual(rows.map((r) => r.muc).sort(), [
    "album",
    "nam_mat",
    "ngay_mat",
    "ngay_mat_am",
    "noi_thuong_tru",
  ]);
  assert.deepEqual(overlay([before], rows).get(before.id), after);
});
