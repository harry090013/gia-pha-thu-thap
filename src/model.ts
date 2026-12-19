import { lunarLabel } from "./date-parts.ts";
export type Contact = { loai: string; giaTri: string; riengTu: boolean; uuTien: string };
export type FamilyDate = {
  goc: string;
  heLich: string;
  ngay: number | null;
  thang: number | null;
  nam: number | null;
  nhuan: boolean;
};
export type Info = {
  ho_ten: string;
  ten_thuong_goi: string | null;
  gioi_tinh: string | null;
  trang_thai: string | null;
  nam_sinh: number | null;
  ngay_sinh: FamilyDate | null;
  ngay_mat: FamilyDate | null;
  nam_mat: number | null;
  ngay_mat_am: FamilyDate | null;
  noi_an_tang: string | null;
  ban_do_mo: string | null;
  noi_thuong_tru: string | null;
  que_quan: string | null;
  chuc_tuoc: string | null;
  lien_he: Contact[] | null;
  tieu_su: string | null;
  chan_dung: string | null;
  album: string[] | null;
  anh_mo: string[] | null;
};
export type Person = Info & { id: string; nha_id: string; doi: number };
export type Change = { nguoi_id: string; muc: string; gia_tri_cu: unknown; gia_tri_moi: unknown };

export function loginEmail(name: string) {
  const slug = name.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(slug))
    throw new Error(
      "Tên đăng nhập chỉ dùng chữ không dấu, số và dấu nối, chấm hoặc gạch dưới giữa các từ.",
    );
  return slug + "@gia-pha.local";
}
export const empty: Info = {
  ho_ten: "",
  ten_thuong_goi: null,
  gioi_tinh: "chua_ro",
  trang_thai: "chua_ro",
  nam_sinh: null,
  ngay_sinh: null,
  ngay_mat: null,
  nam_mat: null,
  ngay_mat_am: null,
  noi_an_tang: null,
  ban_do_mo: null,
  noi_thuong_tru: null,
  que_quan: null,
  chuc_tuoc: null,
  lien_he: [],
  tieu_su: null,
  chan_dung: null,
  album: [],
  anh_mo: [],
};
export const fields = Object.keys(empty) as (keyof Info)[];
export function phone(p: Info) {
  return p.lien_he?.find((c) => c.loai === "phone")?.giaTri ?? "";
}
export function withPhone(p: Info, value: string) {
  const contacts = [...(p.lien_he ?? [])];
  const index = contacts.findIndex((c) => c.loai === "phone");
  if (index < 0 && value)
    contacts.push({ loai: "phone", giaTri: value, riengTu: true, uuTien: "Chưa chọn" });
  else if (index >= 0 && value) contacts[index] = { ...contacts[index], giaTri: value };
  else if (index >= 0) contacts.splice(index, 1);
  return contacts;
}
export const memorial = ["ngay_mat", "ngay_mat_am", "noi_an_tang", "ban_do_mo", "anh_mo"] as const;
export function progress(p: Info) {
  const items: Partial<Record<keyof Info, unknown>> = {
    ho_ten: p.ho_ten,
    ten_thuong_goi: p.ten_thuong_goi,
    gioi_tinh: p.gioi_tinh,
    trang_thai: p.trang_thai,
    ngay_sinh: p.ngay_sinh?.goc || p.nam_sinh,
    noi_thuong_tru: p.noi_thuong_tru,
    album: p.album,
    que_quan: p.que_quan,
    chuc_tuoc: p.chuc_tuoc,
    lien_he: phone(p),
    tieu_su: p.tieu_su,
    chan_dung: p.chan_dung,
  };
  if (p.trang_thai === "da_mat") {
    for (const key of memorial)
      items[key] = key === "ngay_mat" ? p.ngay_mat?.goc || p.nam_mat : p[key];
  }
  const missing = Object.entries(items)
    .filter(([, value]) => !value || !String(value).trim() || value === "chua_ro")
    .map(([key]) => key);
  const total = Object.keys(items).length;
  return { total, done: total - missing.length, missing };
}
export function changes(before: Person, after: Info): Change[] {
  return fields
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((muc) => ({
      nguoi_id: before.id,
      muc,
      gia_tri_cu: before[muc],
      gia_tri_moi: after[muc],
    }));
}
// Các dòng them_* đã được trigger ghi từ dữ liệu có trong cây.
export function overlay(
  people: Person[],
  pending: Pick<Change, "nguoi_id" | "muc" | "gia_tri_moi">[],
) {
  const byId = new Map(people.map((p) => [p.id, { ...p }]));
  for (const c of pending) {
    const p = byId.get(c.nguoi_id);
    if (p && fields.some((k) => k === c.muc)) Object.assign(p, { [c.muc]: c.gia_tri_moi });
  }
  return byId;
}
export function parseDate(
  goc: string,
  lunar = false,
  nhuan = false,
  numericYear?: number | null,
): FamilyDate | null {
  if (!goc) return null;
  if (lunar && numericYear && goc.includes(" năm ")) {
    const [day, month] = goc.split(" năm ")[0].split("/").map(Number);
    if (goc !== lunarLabel(day, month, numericYear)) throw new Error("Năm âm lịch không khớp.");
    goc = day + "/" + month + "/" + numericYear;
  }
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(goc);
  const yearOnly = !lunar && /^\d{4}$/.test(goc);
  if (!match && !yearOnly)
    throw new Error(
      lunar
        ? "Ghi ngày giỗ dạng 15/7 hoặc 15/7/1980."
        : "Ghi ngày dương lịch dạng 12/3/1980, 12/3 hoặc 1980.",
    );
  const ngay = match ? Number(match[1]) : null;
  const thang = match ? Number(match[2]) : null;
  const nam = yearOnly ? Number(goc) : match?.[3] ? Number(match[3]) : null;
  if (
    (nam !== null && nam < 1000) ||
    (thang !== null &&
      ngay !== null &&
      (thang < 1 ||
        thang > 12 ||
        ngay < 1 ||
        ngay > (lunar ? 30 : new Date(Date.UTC(nam ?? 2000, thang, 0)).getUTCDate())))
  )
    throw new Error(lunar ? "Kiểm tra lại ngày giỗ âm lịch." : "Kiểm tra lại ngày dương lịch.");
  if (lunar && ngay && thang && nam) goc = lunarLabel(ngay, thang, nam);
  return { goc, heLich: lunar ? "Âm lịch" : "Dương lịch", ngay, thang, nam, nhuan: lunar && nhuan };
}
export function imageSize(width: number, height: number, limit = 1600) {
  if (![width, height, limit].every((n) => Number.isFinite(n) && n > 0))
    throw new Error("Kích thước ảnh không hợp lệ.");
  const scale = Math.min(1, limit / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export const fieldLabels: Record<keyof Info, string> = {
  ho_ten: "Họ tên",
  ten_thuong_goi: "Tên thường gọi",
  gioi_tinh: "Giới tính",
  trang_thai: "Tình trạng",
  nam_sinh: "Năm sinh",
  nam_mat: "Năm mất",
  ngay_sinh: "Ngày sinh",
  ngay_mat: "Ngày mất dương lịch",
  ngay_mat_am: "Ngày mất âm lịch",
  noi_an_tang: "Nơi an táng",
  ban_do_mo: "Link bản đồ mộ",
  noi_thuong_tru: "Nơi thường trú hiện nay",
  que_quan: "Quê quán",
  chuc_tuoc: "Nghề nghiệp, thành tựu",
  lien_he: "Số điện thoại",
  tieu_su: "Tiểu sử ngắn",
  chan_dung: "Ảnh chân dung",
  album: "Album ảnh",
  anh_mo: "Ảnh mộ",
};
