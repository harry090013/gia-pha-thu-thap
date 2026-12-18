import type { Person } from "./model.ts";
import type { Family } from "./ui.ts";

export function normalizeName(value: string) {
  return value
    .normalize()
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/(^| )\p{L}/gu, (first) => first.toLocaleUpperCase("vi"));
}

export function checkParentChild(parent: number | null, child: number | null, mother = false) {
  if (parent == null || child == null) return "ok";
  const age = child - parent;
  if (age < 14) return "block";
  return age > (mother ? 55 : 60) ? "warn" : "ok";
}

const year = (p: Person) => p.ngay_sinh?.nam ?? p.nam_sinh;

export function checkFamily(p: Person, f: Pick<Family, "parents" | "people">) {
  const warnings: string[] = [];
  const blocks: { message: string; parent: Person }[] = [];
  for (const link of f.parents) {
    if (link.child_id !== p.id && link.parent_id !== p.id) continue;
    const parent = link.parent_id === p.id ? p : f.people.get(link.parent_id);
    const child = link.child_id === p.id ? p : f.people.get(link.child_id);
    if (!parent || !child) continue;
    const a = year(parent),
      b = year(child);
    const result = checkParentChild(a, b, parent.gioi_tinh === "nu");
    if (result === "block")
      blocks.push({
        parent,
        message:
          parent.ho_ten +
          " sinh " +
          a +
          ", không thể có con sinh " +
          b +
          ". Nếu đây là anh/chị/em, hãy quay lại và bấm “+ Thêm con” ở cha/mẹ của họ.",
      });
    if (result === "warn")
      warnings.push(parent.ho_ten + " đã " + (b! - a!) + " tuổi khi sinh " + child.ho_ten + ".");
  }
  return { blocks, warnings };
}

export function spouseWarning(first: number, spouse: Person) {
  const second = year(spouse);
  if (second == null || Math.abs(first - second) <= 30) return "";
  return (
    "Chênh " + Math.abs(first - second) + " tuổi với " + spouse.ho_ten + ". Hãy kiểm tra năm sinh."
  );
}
