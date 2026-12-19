import { test } from "node:test";
import assert from "node:assert/strict";
import { available, childForm, proposal } from "../src/con-ngoai.ts";
import { empty } from "../src/model.ts";
import { groupProposals } from "../src/status.ts";

function person(id, gioi_tinh) {
  return { ...empty, id, nha_id: "n1", doi: 2, ho_ten: "Mẫu " + id, gioi_tinh };
}

function row(fullname, year = "", note = "") {
  const data = new FormData();
  data.set("fullname", fullname);
  data.set("year", year);
  data.set("note", note);
  return data;
}

test("childForm: con gái trong họ dùng con_ngoai, người khác hoặc thêm vợ/chồng dùng dạng cũ", () => {
  const parents = [
    { parent_id: "p1", child_id: "gai", thu_tu: 1, loai: "ruot" },
    { parent_id: "p1", child_id: "trai", thu_tu: 2, loai: "ruot" },
  ];
  assert.equal(childForm(person("gai", "nu"), parents, false), "con_ngoai");
  assert.equal(childForm(person("gai", "nu"), parents, true), "person");
  assert.equal(childForm(person("dau", "nu"), parents, false), "person");
  assert.equal(childForm(person("trai", "nam"), parents, false), "person");
  assert.equal(childForm(person("chuaro", "chua_ro"), parents, false), "person");
});

test("available: trừ đúng số dòng con_ngoai đang chờ duyệt của mẹ", () => {
  const pending = [
    { nguoi_id: "gai", muc: "con_ngoai", gia_tri_moi: [{ hoTen: "A" }, { hoTen: "B" }] },
    { nguoi_id: "gai", muc: "ho_ten", gia_tri_moi: "Tên khác" },
    { nguoi_id: "khac", muc: "con_ngoai", gia_tri_moi: [{ hoTen: "C" }] },
  ];
  assert.equal(available("gai", pending), 28);
  assert.equal(available("khac", pending), 29);
  const full = [{ nguoi_id: "gai", muc: "con_ngoai", gia_tri_moi: Array(35).fill({ hoTen: "X" }) }];
  assert.equal(available("gai", full), 0);
});

test("proposal: tạo đề xuất con_ngoai hợp lệ và từ chối dữ liệu xấu", () => {
  const sent = proposal(
    "gai",
    [row("  Trần An ".normalize("NFD"), "2015", " Con đầu "), row("Trần Bình", "", "   ")],
    30,
  );
  assert.deepEqual(sent, {
    nguoi_id: "gai",
    muc: "con_ngoai",
    gia_tri_cu: null,
    gia_tri_moi: [{ hoTen: "Trần An", namSinh: 2015, ghiChu: "Con đầu" }, { hoTen: "Trần Bình" }],
  });
  assert.throws(() => proposal("gai", [], 30));
  assert.throws(() => proposal("gai", [row("A"), row("B")], 1));
  assert.throws(() => proposal("gai", [row("   ")], 30));
  assert.throws(() => proposal("gai", [row("a".repeat(121))], 30));
  assert.throws(() => proposal("gai", [row("A", "0")], 30));
  assert.throws(() => proposal("gai", [row("A", "-5")], 30));
  assert.throws(() => proposal("gai", [row("A", "10000")], 30));
  assert.throws(() => proposal("gai", [row("A", "abc")], 30));
  assert.throws(() => proposal("gai", [row("A", "2015", "b".repeat(301))], 30));
});

test("groupProposals: hiển thị nhãn Con (cháu ngoại) cho mục con_ngoai", () => {
  const people = new Map([["gai", { ho_ten: "Nguyễn Thị Mẫu" }]]);
  const groups = groupProposals(
    [
      {
        id: "1",
        nguoi_id: "gai",
        nguoi_sua: "u",
        muc: "con_ngoai",
        luc_sua: "2026-12-19T10:00:00Z",
        trang_thai: "cho",
        da_nhap: false,
        luc_duyet: null,
      },
    ],
    [],
    [],
    people,
    "u",
    null,
  );
  assert.deepEqual(groups.cho[0].items, ["Con (cháu ngoại)"]);
});
