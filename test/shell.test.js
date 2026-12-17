import test from "node:test";
import assert from "node:assert/strict";
import { request } from "../src/shell.ts";
test("Chỉ tin khung cách ly hiện tại, kiểm quyền và mã người", () => {
  const source = {};
  const data = { type: "pha:ui", action: "add", id: "demo" };
  const e = { source, origin: "null", data };
  assert.equal(request(e, source, true).id, "demo");
  assert.equal(request(e, source, false), undefined);
  assert.equal(request(e, {}, true), undefined);
  assert.equal(request({ ...e, origin: "https://invalid.local" }, source, true), undefined);
  assert.equal(request({ ...e, data: { ...data, extra: 1 } }, source, true), undefined);
  for (const [action, id] of [
    ["enter", "a"],
    ["map", "javascript:alert(1)"],
    ["admin", ""],
    ["remember", 123],
  ])
    assert.equal(request({ ...e, data: { ...data, action, id } }, source, true), undefined);
  for (const action of ["exit", "enter", "ready", "logout", "print"])
    assert.equal(
      request({ ...e, data: { ...data, action, id: "" } }, source, false).action,
      action,
    );
});
