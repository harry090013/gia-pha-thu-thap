import type { Person } from "./model.ts";
import { lunarDays } from "./lunar-days.ts";

export function suggestName(name: string, previous: string, person: string, kind: string) {
  const suggestion = kind === "gio" && person ? "Giỗ " + person : "";
  return { suggestion, name: !name.trim() || name === previous ? suggestion : name };
}

export function proposal(data: FormData, people: Map<string, Person>, home: string) {
  function field(key: string, limit = 40) {
    const value = String(data.get(key) ?? "")
      .trim()
      .normalize();
    if (value.length > limit) throw Error("Nội dung quá dài.");
    return value;
  }
  function number(key: string, max: number, label: string) {
    const raw = field(key);
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > max)
      throw Error(label + " không hợp lệ.");
    return Number(raw);
  }
  const ten = field("ten", 160);
  if (!ten) throw Error("Hãy nhập tên sự kiện.");
  const nguoi_id = field("nguoi_id", 500) || null;
  if (nguoi_id && people.get(nguoi_id)?.nha_id !== home)
    throw Error("Hãy chọn người trong nhà mình.");
  const loai = field("loai");
  const he_lich = field("he_lich");
  const lap_lai = field("lap_lai");
  if (
    !["gio", "hop_ho", "le", "khac"].includes(loai) ||
    !["am", "duong"].includes(he_lich) ||
    !["hang_nam", "mot_lan"].includes(lap_lai)
  )
    throw Error("Hãy chọn loại, lịch và cách lặp lại.");
  const thang = number("thang", 12, "Tháng");
  const nam = field("nam") ? number("nam", 9999, "Năm") : null;
  if (!nam && lap_lai === "mot_lan") throw Error("Sự kiện một lần cần có năm.");
  const y = nam ?? 2000;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const ngay = number("ngay", he_lich === "am" ? 30 : days[thang - 1], "Ngày");
  const nhuan = he_lich === "am" && data.has("nhuan");
  const months = nam && he_lich === "am" ? lunarDays[nam] : undefined;
  if (months) {
    if (nhuan && thang !== months[12]) throw Error("Tháng này không nhuận trong năm đã chọn.");
    if (ngay > months[nhuan ? 13 : thang - 1]) throw Error("Tháng âm lịch này chỉ có 29 ngày.");
  }
  return {
    ten,
    loai,
    nguoi_id,
    he_lich,
    ngay,
    thang,
    nam,
    nhuan,
    lap_lai,
    dia_diem: field("dia_diem", 250) || null,
    gio: field("gio") || null,
    ghi_chu: field("ghi_chu", 2000) || null,
  };
}

export type Proposal = ReturnType<typeof proposal>;
export type Sent = Proposal & { id: string; nguoi_sua: string; da_nhap: boolean; luc_tao: string };
export function canRemove(row: Sent, user: string) {
  return !row.da_nhap && row.nguoi_sua === user;
}
