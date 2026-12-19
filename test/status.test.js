import { test } from "node:test";
import assert from "node:assert/strict";
import { groupProposals, unseenCount, nhacText } from "../src/status.ts";

const sent = "2026-12-15T00:00:00Z";
const reviewed = "2026-12-19T02:12:00Z";
const later = "2026-12-20T02:12:00Z";
const people = new Map([["p", { ho_ten: "Người mẫu A" }]]);
function row(id, trang_thai = "cho", extra = {}) {
  return {
    id,
    nguoi_id: "p",
    nguoi_sua: "u",
    muc: "ho_ten",
    luc_sua: sent,
    trang_thai,
    da_nhap: trang_thai !== "cho",
    luc_duyet: trang_thai === "cho" ? null : reviewed,
    ...extra,
  };
}
function group(rows, events = [], reasons = [], edition = sent) {
  return groupProposals(rows, events, reasons, people, "u", edition);
}
const reason = (dong_id, ly_do, bang = "thay_doi") => ({ dong_id, ly_do, bang });
test("Gộp cùng người và lần gửi, ưu tiên chờ, xếp mới trước", () => {
  const { cho } = group([
    row("1"),
    row("2", "da_duyet", { muc: "them_nguoi" }),
    row("3", "cho", { luc_sua: later }),
    row("4", "cho", { nguoi_id: "q" }),
    row("5", "cho", { muc: "them_quan_he" }),
    row("6", "cho", { muc: "them_hon_phoi" }),
  ]);
  assert.equal(cho.length, 3);
  assert.equal(cho[0].sent, later);
  assert.equal(cho[1].name, "Người mẫu A");
  assert.deepEqual(cho[1].items, [
    "Họ tên",
    "Thêm người mới",
    "Thêm quan hệ cha mẹ – con",
    "Thêm vợ chồng",
  ]);
});
test("Duyệt một phần, loại người khác và lý do sai bảng", () => {
  const groups = group(
    [
      row("1", "da_duyet"),
      row("2", "tu_choi", { luc_duyet: later }),
      row("3", "tu_choi", { nguoi_sua: "v" }),
    ],
    [],
    [reason("2", "Thiếu nguồn"), reason("3", "Riêng"), reason("2", "Sai bảng", "su_kien_de_xuat")],
  );
  const [g] = groups.da_duyet;
  assert.equal(g.partial, true);
  assert.deepEqual(g.reasons, ["Thiếu nguồn"]);
  assert.equal(g.luc_duyet, later);
  assert.equal(unseenCount(groups, reviewed), 1);
  assert.equal(unseenCount(groups, later), 0);
});
test("Mỗi sự kiện riêng, từ chối và lý do theo đúng người gửi", () => {
  const event = { ...row("1", "tu_choi"), ten: "Sự kiện mẫu", luc_tao: later };
  const groups = group(
    [row("1", "tu_choi"), row("2", "tu_choi")],
    [event, { ...event, id: "2" }, { ...event, id: "3", nguoi_sua: "v" }],
    [
      reason("1", "Trùng"),
      reason("1", "Sai ngày", "su_kien_de_xuat"),
      reason("3", "Riêng", "su_kien_de_xuat"),
    ],
  );
  assert.equal(groups.tu_choi.length, 3);
  assert.deepEqual(
    groups.tu_choi.map((g) => g.reasons),
    [["Sai ngày"], [], ["Trùng"]],
  );
  assert.equal(unseenCount(groups, null), 3);
});
test("Lịch sử giữ lý do cũ và dùng ghi chú mặc định khi thiếu", () => {
  const groups = group(
    [
      row("1", "da_duyet", { luc_duyet: null, trang_thai: undefined }),
      row("2", "tu_choi", { luc_duyet: null, luc_sua: later }),
    ],
    [],
    [reason("2", "Trùng")],
  );
  assert.deepEqual(
    groups.lich_su.map((g) => g.reasons),
    [["Trùng"], ["Đã xử lý trước Đợt 15"]],
  );
  assert.equal(unseenCount(groups, null), 0);
  assert.equal(groups.da_duyet.length + groups.tu_choi.length, 0);
});
test("Chỉ chờ cập nhật khi duyệt sau bản phả", () => {
  const rows = [row("1", "da_duyet")];
  assert.equal(group(rows).da_duyet[0].choCapNhat, true);
  assert.equal(group(rows).da_duyet[0].partial, false);
  assert.equal(group(rows, [], [], reviewed).da_duyet[0].choCapNhat, false);
  assert.equal(group([row("1", "tu_choi")]).tu_choi[0].choCapNhat, false);
});
const info = {
  cho_lau_nhat: sent,
  lan_cuoi: null,
  lan_sau: null,
  so_lan_7_ngay: 0,
  co_the_nhac: false,
};
test("RPC cho phép nhắc", () => {
  assert.deepEqual(nhacText({ ...info, co_the_nhac: true }, reviewed), {
    enabled: true,
    label: "Nhắc anh Hiếu duyệt",
  });
});
test("Chưa đủ 48 giờ", () => {
  assert.deepEqual(nhacText(info, sent), {
    enabled: false,
    label: "Chỉ nhắc được khi có đề xuất chờ quá 48 giờ",
  });
});
test("Thời hạn RPC theo giờ Việt Nam", () => {
  assert.deepEqual(
    nhacText({ ...info, lan_cuoi: reviewed, lan_sau: later, so_lan_7_ngay: 3 }, reviewed),
    { enabled: false, label: "Đã nhắc lúc 09:12 19/12, nhắc lại được sau 09:12 20/12" },
  );
});
