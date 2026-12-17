import test from "node:test";
import assert from "node:assert/strict";
import { proposal, suggestName, canRemove } from "../src/events.ts";

test("Đối chiếu tháng thiếu và tháng nhuận theo năm âm", () => {
  assert.throws(() => submit({ nam: "2026", ngay: "30" }), /29 ngày/);
  assert.throws(() => submit({ nam: "2025", nhuan: "on" }), /không nhuận/);
  const leap = { nam: "2025", thang: "6", nhuan: "on" };
  assert.equal(submit({ ...leap, ngay: "29" }).nhuan, true);
  assert.throws(() => submit({ ...leap, ngay: "30" }), /29 ngày/);
});

const people = new Map([
  ["a", { nha_id: "1" }],
  ["b", { nha_id: "2" }],
]);
function submit(changes = {}) {
  const data = new FormData();
  const fields = {
    ten: " Giỗ mẫu ".normalize("NFD"),
    loai: "gio",
    he_lich: "am",
    lap_lai: "hang_nam",
    ngay: "09",
    thang: "2",
    nguoi_id: "a",
    ...changes,
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return proposal(data, people, "1");
}

test("Giỗ tự điền theo người, giữ tên tự nhập", () => {
  assert.equal(suggestName("", "", "A", "gio").name, "Giỗ A");
  assert.equal(suggestName("Giỗ A", "Giỗ A", "B", "gio").name, "Giỗ B");
  assert.equal(suggestName("Giỗ A", "Giỗ A", "B", "le").name, "");
  assert.equal(suggestName("Tên riêng", "Giỗ A", "B", "gio").name, "Tên riêng");
});

test("Chỉ gửi trường nhập, chuẩn hoá và bỏ khoảng trắng", () => {
  assert.deepEqual(
    submit({
      nhuan: "on",
      da_nhap: "true",
      nha_id: "2",
      gio: " 8h ",
      dia_diem: " Nhà ",
      ghi_chu: "  ",
    }),
    {
      ten: "Giỗ mẫu",
      loai: "gio",
      nguoi_id: "a",
      he_lich: "am",
      lap_lai: "hang_nam",
      nhuan: true,
      ngay: 9,
      thang: 2,
      nam: null,
      gio: "8h",
      dia_diem: "Nhà",
      ghi_chu: null,
    },
  );
  assert.equal(submit({ nguoi_id: "" }).nguoi_id, null);
});

test("Chặn dữ liệu sai trước khi gửi", () => {
  for (const changes of [
    { ten: " " },
    { nguoi_id: "b" },
    { nguoi_id: "z" },
    { loai: "x" },
    { he_lich: "x" },
    { ngay: "31" },
    { ngay: "0" },
    { ngay: "1e1" },
    { thang: "13" },
    { nam: "0000" },
    { lap_lai: "mot_lan" },
    { ghi_chu: "a".repeat(2001) },
    { he_lich: "duong", ngay: "31", thang: "4" },
    { he_lich: "duong", ngay: "29", nam: "1900" },
  ])
    assert.throws(() => submit(changes));
  assert.equal(
    submit({ he_lich: "duong", ngay: "29", nam: "2000", nhuan: "on", lap_lai: "mot_lan" }).nhuan,
    false,
  );
  assert.equal(submit({ he_lich: "duong", ngay: "29" }).nam, null);
});

test("Chỉ người gửi được xoá khi chờ duyệt", () => {
  const row = { nguoi_sua: "a", da_nhap: false };
  assert.equal(canRemove(row, "a"), true);
  assert.equal(canRemove(row, "b"), false);
  assert.equal(canRemove({ ...row, da_nhap: true }, "a"), false);
});
