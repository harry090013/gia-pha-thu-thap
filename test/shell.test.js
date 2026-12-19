import test from "node:test";
import assert from "node:assert/strict";
import { connect, request, sendBadge } from "../src/shell.ts";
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

test("Chỉ đại diện được mở đề xuất từ khung hiện tại với id rỗng", (t) => {
  const source = { postMessage() {} };
  const data = { type: "pha:ui", action: "proposals", id: "" };
  const message = { source, origin: "null", data };
  assert.equal(request(message, source, false), undefined);
  assert.equal(request(message, {}, true), undefined);
  assert.equal(request({ ...message, data: { ...data, id: "demo" } }, source, true), undefined);

  const win = new EventTarget();
  const doc = new EventTarget();
  doc.querySelector = () => ({ close() {} });
  globalThis.window = win;
  globalThis.document = doc;
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const open = t.mock.fn();
  const stop = connect(
    { contentWindow: source },
    { classList: { remove() {} } },
    "demo",
    "Demo",
    "A",
    assert.fail,
    open,
    assert.fail,
    assert.fail,
  );
  function dispatch(action) {
    win.dispatchEvent(Object.assign(new Event("message"), { ...message, data: { ...data, action } }));
  }
  dispatch("admin");
  assert.equal(open.mock.callCount(), 0);
  dispatch("proposals");
  assert.equal(open.mock.callCount(), 1);
  stop();
});

test("Gửi số chưa xem vào khung kể cả khi đã xem hết", () => {
  const sent = [];
  const frame = { contentWindow: { postMessage: (...args) => sent.push(args) } };
  sendBadge(frame, 3);
  sendBadge(frame, 0);
  assert.deepEqual(sent, [
    [{ type: "pha:badge", count: 3 }, "*"],
    [{ type: "pha:badge", count: 0 }, "*"],
  ]);
});
