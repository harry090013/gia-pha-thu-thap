export type Photo = { path: string; chu_thich: string };
export type Draft = {
  tac_gia: string;
  tieu_de: string;
  noi_dung: string;
  nam: number | null;
  thang: number | null;
  ngay: number | null;
  khoang: boolean;
  nguoi_ids: string[];
  anh: Photo[];
};
export type Memory = Draft & {
  id: string;
  nguoi_dang: string;
  luc_sua: string;
  trang_thai: "cho" | "da_duyet" | "tu_choi";
};
export type Notice = { luc: string; tieu_de: string; lien_ket: string };
export const markerKey = "gp.thongBao.mocXem";
export const preparing = "Tính năng Ký ức đang chuẩn bị";

export function fold(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}
export const loginHint = "gp.dangNhap";
export type TagPerson = { id: string; ho_ten: string; doi: number };

export function suggestPeople(people: TagPerson[], query: string, selected: Set<string>) {
  const terms = fold(query).split(/\s+/);
  const results: { id: string; label: string }[] = [];
  if (!terms[0]) return results;
  for (const { id, ho_ten, doi } of people) {
    if (selected.has(id)) continue;
    const name = fold(ho_ten);
    if (terms.every((part) => name.includes(part))) {
      results.push({ id, label: ho_ten + " · Đời " + doi });
      if (results.length === 20) break;
    }
  }
  return results;
}

export function filterMemories(
  rows: Memory[],
  names: Map<string, string>,
  person: string,
  author: string,
) {
  const who = fold(person),
    by = fold(author);
  return rows.filter(
    (row) =>
      fold(row.tac_gia).includes(by) &&
      (!who || row.nguoi_ids.some((id) => fold(names.get(id) ?? "").includes(who))),
  );
}

type StoryDate = Pick<Draft, "nam" | "thang" | "ngay" | "khoang">;

export function chronology<T extends StoryDate>(rows: T[]) {
  const result = new Map<number | null, Map<number | null, T[]>>();
  const sorted = [...rows].sort(
    (a, b) =>
      (a.nam ?? Infinity) - (b.nam ?? Infinity) ||
      (a.thang ?? 0) - (b.thang ?? 0) ||
      (a.ngay ?? 0) - (b.ngay ?? 0),
  );
  for (const row of sorted) {
    const decade = row.nam === null ? null : Math.floor(row.nam / 10) * 10;
    const years = result.get(decade) ?? new Map<number | null, T[]>();
    result.set(decade, years);
    const items = years.get(row.nam) ?? [];
    items.push(row);
    years.set(row.nam, items);
  }
  return result;
}
export function when(row: StoryDate) {
  const date = [row.ngay, row.thang, row.nam].filter((n) => n !== null).join("/");
  return date ? (row.khoang ? "khoảng " : "") + date : "Chưa rõ năm";
}
export function validateDraft(row: Draft) {
  const length = (s: string) => Array.from(s).length;
  if (!row.tac_gia.trim() || length(row.tac_gia) > 80) return "Tác giả cần từ 1 đến 80 ký tự.";
  if (!row.tieu_de.trim() || length(row.tieu_de) > 160) return "Tiêu đề cần từ 1 đến 160 ký tự.";
  if (length(row.noi_dung) > 20000) return "Nội dung tối đa 20.000 ký tự.";
  if (row.anh.length > 10) return "Tối đa 10 ảnh.";
  if (row.anh.some((p) => length(p.chu_thich) > 300)) return "Chú thích tối đa 300 ký tự.";
  if (row.nguoi_ids.length > 20) return "Chỉ gắn tối đa 20 người.";
  const { nam, thang, ngay } = row;
  const valid = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  if (nam !== null && !valid(nam, 9999)) return "Năm không hợp lệ.";
  if (thang !== null && !valid(thang, 12)) return "Tháng không hợp lệ.";
  const leap = nam === null || nam % 400 === 0 || (nam % 4 === 0 && nam % 100 !== 0);
  if (
    ngay !== null &&
    (thang === null ||
      !valid(ngay, [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][thang]))
  )
    return "Hãy kiểm tra ngày và tháng.";
  return "";
}
export function photoPath(uid: string) {
  if (!/^[a-z0-9-]+$/i.test(uid)) throw Error("Tài khoản không hợp lệ.");
  return uid + "/" + crypto.randomUUID() + ".jpg";
}
export function newCount(rows: Pick<Notice, "luc">[], marker: string | null) {
  const since = marker ? Date.parse(marker) : NaN;
  return rows.filter((r) => Date.parse(r.luc) > (Number.isFinite(since) ? since : -Infinity))
    .length;
}
export function noticeTarget(hash: string) {
  return /^#(?:profile|ky-uc\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(hash);
}
