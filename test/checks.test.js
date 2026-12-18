import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeName, checkParentChild, checkFamily, spouseWarning } from "../src/checks.ts";
import { parseDate } from "../src/model.ts";
import { ageGuard } from "../src/form-checks.ts";

test("Tên tiếng Việt, khoảng trắng và Unicode tổ hợp", () => {
  assert.equal(normalizeName("  nguyễn  quang\ttiến ".normalize("NFD")), "Nguyễn Quang Tiến");
  assert.equal(normalizeName("phan nguyễn thiên an"), "Phan Nguyễn Thiên An");
  assert.equal(normalizeName("Nguyễn linh Đan"), "Nguyễn Linh Đan");
});

test("Tuổi cha mẹ, kể cả khi chưa biết năm", () => {
  assert.equal(checkParentChild(2015, 2017), "block");
  assert.equal(checkParentChild(2015, 2014), "block");
  assert.equal(checkParentChild(1980, 2005), "ok");
  assert.equal(checkParentChild(1940, 2005), "warn");
  assert.equal(checkParentChild(1980, 1994), "ok");
  assert.equal(checkParentChild(1940, 2000), "ok");
  assert.equal(checkParentChild(1940, 1995, true), "ok");
  assert.equal(checkParentChild(1940, 1996, true), "warn");
  assert.equal(checkParentChild(null, 2005), "ok");
});

const parent = { id: "p", ho_ten: "Anh", nam_sinh: 2015 };
const child = { id: "c", ho_ten: "Em", ngay_sinh: parseDate("2017") };
const family = {
  people: new Map([
    ["p", parent],
    ["c", child],
  ]),
  parents: [{ parent_id: "p", child_id: "c" }],
  marriages: [],
};
test("Đổi năm ở cả hai đầu quan hệ và kiểm tra hôn phối", () => {
  assert.match(
    checkFamily(child, family).blocks[0].message,
    /Anh sinh 2015, không thể có con sinh 2017.*anh\/chị\/em/,
  );
  assert.equal(checkFamily(parent, family).blocks.length, 1);
  assert.equal(spouseWarning(1987, child), "");
  assert.match(spouseWarning(1986, child), /31 tuổi/);
});

test("Không thể bấm lại để bỏ chặn, cảnh báo cần xác nhận lại sau khi sửa", () => {
  const form = new EventTarget();
  const message = { replaceChildren() {}, append() {}, classList: { add() {}, remove() {} } };
  const save = ageGuard(form, message, family, () => {});
  assert.equal(save(child), false);
  assert.equal(save(child), false);
  const older = { ...parent, nam_sinh: 1940 };
  assert.equal(save(older), false);
  form.dispatchEvent(new Event("input"));
  assert.equal(save(older), false);
  assert.equal(save(older), true);
});
