import test from "node:test";
import assert from "node:assert/strict";
import { joinDate, suggestLunar } from "../src/date-parts.ts";
import { parseDate } from "../src/model.ts";

test("Ghép ngày sinh, năm sinh và ngày giỗ", () => {
  assert.equal(joinDate("12", "3", "1980"), "12/3/1980");
  assert.equal(joinDate("", "", "1980"), "1980");
  assert.equal(joinDate("15", "7"), "15/7");
  assert.equal(joinDate("", ""), "");
  assert.equal(parseDate(joinDate("15", "7"), true, true).nhuan, true);
  assert.throws(() => parseDate(joinDate("", "3", "1980")));
  assert.throws(() => parseDate(joinDate("12", "")));
});

test("Ngày giỗ giữ năm số khi hiển thị can chi, gợi ý theo bảng âm", () => {
  const date = parseDate(joinDate("16", "4", "2026"), true);
  assert.equal(date.goc, "16/04 năm Bính Ngọ");
  assert.equal(date.nam, 2026);
  assert.deepEqual(parseDate(date.goc, true, false, date.nam), date);
  assert.deepEqual(suggestLunar(1, 6, 2026), { ngay: 16, thang: 4, nam: 2026, nhuan: false });
  assert.deepEqual(suggestLunar(25, 7, 2025), { ngay: 1, thang: 6, nam: 2025, nhuan: true });
  assert.equal(suggestLunar(1, 1, 1800), undefined);
  assert.equal(suggestLunar(31, 2, 2026), undefined);
});
