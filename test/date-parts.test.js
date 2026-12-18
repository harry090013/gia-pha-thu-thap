import test from "node:test";
import assert from "node:assert/strict";
import { joinDate } from "../src/date-parts.ts";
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
