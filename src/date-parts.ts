import { lunarDays } from "./lunar-days.ts";
export function canChi(year: number) {
  const stems = "Giáp Ất Bính Đinh Mậu Kỷ Canh Tân Nhâm Quý".split(" ");
  const branches = "Tý Sửu Dần Mão Thìn Tỵ Ngọ Mùi Thân Dậu Tuất Hợi".split(" ");
  return stems[(year + 6) % 10] + " " + branches[(year + 8) % 12];
}
export function lunarLabel(day: number, month: number, year: number) {
  return (
    String(day).padStart(2, "0") + "/" + String(month).padStart(2, "0") + " năm " + canChi(year)
  );
}

// Mốc tháng Giêng từ lunar-table.json. Tính bằng UTC để không phụ thuộc múi giờ máy.
export function suggestLunar(day: number, month: number, year: number) {
  const time = Date.UTC(year, month - 1, day);
  if (new Date(time).getUTCDate() !== day || month < 1 || month > 12 || year > 2100) return;
  let left = (time - Date.UTC(1900, 0, 31)) / 86400000;
  if (left < 0) return;
  for (let nam = 1900; nam <= year; nam++) {
    const months = lunarDays[nam];
    if (!months) return;
    for (let thang = 1; thang <= 12; thang++) {
      if (left < months[thang - 1]) return { ngay: left + 1, thang, nam, nhuan: false };
      left -= months[thang - 1];
      if (months[12] === thang) {
        if (left < months[13]) return { ngay: left + 1, thang, nam, nhuan: true };
        left -= months[13];
      }
    }
  }
}
export function joinDate(day: string, month: string, year = "") {
  if (!day && !month) return year;
  return day + "/" + month + (year ? "/" + year : "");
}
