export function joinDate(day: string, month: string, year = "") {
  if (!day && !month) return year;
  return day + "/" + month + (year ? "/" + year : "");
}
