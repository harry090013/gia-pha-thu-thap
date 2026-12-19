import { fieldLabels } from "./model.ts";

type Status = "cho" | "da_duyet" | "tu_choi";
type Submission = {
  id: string;
  nguoi_sua: string;
  trang_thai?: Status;
  luc_duyet?: string | null;
  da_nhap: boolean;
};
export type Edit = Submission & { nguoi_id: string; muc: string; luc_sua: string };
export type ProposedEvent = Submission & { ten: string; luc_tao: string };
export type Reason = { bang: "thay_doi" | "su_kien_de_xuat"; dong_id: string; ly_do: string };
export type Group = {
  name: string;
  items: string[];
  sent: string;
  luc_duyet: string | null;
  trang_thai: Status;
  partial: boolean;
  reasons: string[];
  choCapNhat: boolean;
};
export type Groups = Record<Status | "lich_su", Group[]>;
const labels: Record<string, string> = {
  ...fieldLabels,
  con_ngoai: "Con (cháu ngoại)",
  them_nguoi: "Thêm người mới",
  them_quan_he: "Thêm quan hệ cha mẹ – con",
  them_hon_phoi: "Thêm vợ chồng",
};

export function groupProposals(
  rows: Edit[],
  events: ProposedEvent[],
  reasons: Reason[],
  people: ReadonlyMap<string, { ho_ten: string }>,
  userId: string,
  banPhaLucTao: string | null,
  preStage = "Đã xử lý trước Đợt 15",
): Groups {
  const groups: Groups = { cho: [], da_duyet: [], tu_choi: [], lich_su: [] };
  const byId = new Map(reasons.map((r) => [r.bang + ":" + r.dong_id, r.ly_do.trim()]));
  function add(
    table: Reason["bang"],
    batch: Submission[],
    name: string,
    sent: string,
    items: string[],
  ) {
    const states = batch.map((row) => row.trang_thai ?? (row.da_nhap ? "da_duyet" : "cho"));
    const status = states.includes("cho")
      ? "cho"
      : states.every((s) => s === "tu_choi")
        ? "tu_choi"
        : "da_duyet";
    let reviewed: string | null = null;
    const notes = new Set<string>();
    for (const row of batch) {
      if (row.luc_duyet && (!reviewed || Date.parse(row.luc_duyet) > Date.parse(reviewed)))
        reviewed = row.luc_duyet;
      const reason = byId.get(table + ":" + row.id);
      if (reason && row.trang_thai === "tu_choi") notes.add(reason);
    }
    const history = status !== "cho" && !reviewed;
    if (history && !notes.size) notes.add(preStage);
    groups[history ? "lich_su" : status].push({
      name,
      sent,
      items,
      luc_duyet: reviewed,
      trang_thai: status,
      partial: status === "da_duyet" && states.includes("tu_choi"),
      reasons: [...notes],
      choCapNhat:
        status === "da_duyet" &&
        !!reviewed &&
        (!banPhaLucTao || Date.parse(reviewed) > Date.parse(banPhaLucTao)),
    });
  }
  const batches = new Map<string, Edit[]>();
  for (const row of rows) {
    if (row.nguoi_sua !== userId) continue;
    const key = JSON.stringify([row.nguoi_id, row.luc_sua]);
    const batch = batches.get(key) ?? [];
    batch.push(row);
    batches.set(key, batch);
  }
  for (const batch of batches.values()) {
    const { nguoi_id, luc_sua } = batch[0];
    const items = batch.map(({ muc }) => (Object.hasOwn(labels, muc) ? labels[muc] : muc));
    add("thay_doi", batch, people.get(nguoi_id)?.ho_ten || nguoi_id, luc_sua, [...new Set(items)]);
  }
  for (const event of events) {
    if (event.nguoi_sua === userId)
      add("su_kien_de_xuat", [event], event.ten, event.luc_tao, ["Đề xuất sự kiện"]);
  }
  for (const list of Object.values(groups))
    list.sort((a, b) => Date.parse(b.sent) - Date.parse(a.sent));
  return groups;
}

export function unseenCount(groups: Groups, mocDaXem: string | null) {
  const since = mocDaXem ? Date.parse(mocDaXem) : 0;
  return Object.values(groups)
    .flat()
    .filter((g) => g.luc_duyet && Date.parse(g.luc_duyet) > (since || 0)).length;
}

export type Reminder = {
  cho_lau_nhat: string | null;
  lan_cuoi: string | null;
  so_lan_7_ngay: number;
  co_the_nhac: boolean;
  lan_sau: string | null;
};
const clock = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  day: "2-digit",
  month: "2-digit",
});
function time(value: string) {
  const parts = Object.fromEntries(
    clock.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
  );
  return parts.hour + ":" + parts.minute + " " + parts.day + "/" + parts.month;
}
export function nhacText(info: Reminder, now: number | Date | string = Date.now()) {
  if (info.co_the_nhac) return { enabled: true, label: "Nhắc anh Hiếu duyệt" };
  if (info.lan_cuoi && info.lan_sau && Date.parse(info.lan_sau) > new Date(now).getTime())
    return {
      enabled: false,
      label: "Đã nhắc lúc " + time(info.lan_cuoi) + ", nhắc lại được sau " + time(info.lan_sau),
    };
  return { enabled: false, label: "Chỉ nhắc được khi có đề xuất chờ quá 48 giờ" };
}
