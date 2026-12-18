import assert from "node:assert/strict";
import test from "node:test";
import { treeOrder } from "../src/order.ts";

function family(rows) {
  return new Map(rows.map(([id, doi, ho_ten = id]) => [id, { id, doi, ho_ten }]));
}

function child(parent_id, child_id, thu_tu) {
  return { parent_id, child_id, thu_tu, loai: "ruot" };
}

test("Thứ tự nhà đời 12 quyết định cả thứ tự con đời 13", () => {
  const people = family([
    ["A", 12, "An"],
    ["B", 12, "Bình"],
    ["A1", 13],
    ["B1", 13],
  ]);
  const parents = [child("A", "A1", 1), child("B", "B1", 1)];
  const order = treeOrder(people, parents, [], new Map([["A", 2], ["B", 1]]));
  assert.deepEqual([...order.keys()], ["B", "A", "B1", "A1"]);
});

test("Theo đời, nhánh và thứ tự sinh, người lẻ cuối đời theo tên", () => {
  const people = family([
    ["C1", 14],
    ["B2", 14, "An"],
    ["C", 13],
    ["W", 13],
    ["A", 12],
    ["B1", 14, "Zin"],
    ["B", 13],
    ["L", 14, "Lan"],
    ["D", 14, "Dũng"],
  ]);
  const parents = [
    child("A", "C", 2),
    child("A", "B", 1),
    child("C", "C1", 1),
    child("B", "B2", 2),
    child("B", "B1", 1),
  ];
  const order = treeOrder(people, parents, [{ a: "B", b: "W" }]);
  assert.deepEqual([...order.keys()], ["A", "B", "W", "C", "B1", "B2", "C1", "D", "L"]);
});

test("Cha/mẹ đứng trước quyết định thứ tự dù liên kết xuất hiện sau", () => {
  const people = family([
    ["A", 1],
    ["B", 2],
    ["W", 2],
    ["X", 3],
    ["Y", 3],
  ]);
  const parents = [
    child("A", "B", 1),
    child("W", "Y", 1),
    child("W", "X", 2),
    child("B", "X", 1),
    child("B", "Y", 2),
  ];
  const order = treeOrder(people, parents, [{ a: "W", b: "B" }]);
  assert.deepEqual([...order.keys()], ["A", "B", "W", "X", "Y"]);
});

test("Hôn phối theo thu_tu hoặc giữ thứ tự xuất hiện khi thiếu", () => {
  const people = family([
    ["A", 1],
    ["B", 2],
    ["W", 2],
    ["V", 2],
    ["X", 2],
    ["Y", 2],
  ]);
  const marriages = [
    { a: "B", b: "Y" },
    { a: "B", b: "X" },
    { a: "B", b: "V", thu_tu: 2 },
    { a: "B", b: "W", thu_tu: 1 },
  ];
  const order = treeOrder(people, [child("A", "B", 1)], Object.freeze(marriages));
  assert.deepEqual([...order.keys()], ["A", "B", "W", "V", "Y", "X"]);
});
