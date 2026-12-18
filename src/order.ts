import type { Person } from "./model.ts";

export type ParentLink = { parent_id: string; child_id: string; thu_tu: number; loai: string };
export type Marriage = { a: string; b: string; thu_tu?: number | null };
type Member = Pick<Person, "id" | "doi" | "ho_ten">;

export function treeOrder(
  people: ReadonlyMap<string, Member>,
  parents: readonly ParentLink[],
  marriages: readonly Marriage[],
  rootOrder?: ReadonlyMap<string, number>,
) {
  const generations = new Map<number, Member[]>();
  for (const p of people.values()) {
    const group = generations.get(p.doi) ?? [];
    group.push(p);
    generations.set(p.doi, group);
  }

  const children = new Map<string, ParentLink[]>();
  const hasParent = new Set<string>();
  for (const link of parents) {
    if (!people.has(link.parent_id) || !people.has(link.child_id)) continue;
    const group = children.get(link.parent_id) ?? [];
    group.push(link);
    children.set(link.parent_id, group);
    hasParent.add(link.child_id);
  }

  const spouses = new Map<string, string[]>();
  const attached = new Set<string>();
  const byMarriage = [...marriages].sort((x, y) => (x.thu_tu ?? Infinity) - (y.thu_tu ?? Infinity));
  for (const { a, b } of byMarriage) {
    if (!people.has(a) || people.get(a)?.doi !== people.get(b)?.doi) continue;
    if (hasParent.has(a) && hasParent.has(b)) continue;
    // Nếu cả hai đều ở gốc, giữ a làm người đứng trước như khi thêm hôn phối.
    const [anchor, spouse] = hasParent.has(b) ? [b, a] : [a, b];
    const group = spouses.get(anchor) ?? [];
    group.push(spouse);
    spouses.set(anchor, group);
    attached.add(spouse);
  }

  const order = new Map<string, number>();
  const childRank = new Map<string, number>();
  function place(id: string) {
    if (order.has(id)) return;
    order.set(id, order.size);
    // Cha/mẹ đi trước giữ chỗ cho con, kể cả khi con có hai liên kết.
    const links = children.get(id) ?? [];
    for (const link of links.sort((x, y) => x.thu_tu - y.thu_tu)) {
      if (!childRank.has(link.child_id)) childRank.set(link.child_id, childRank.size);
    }
  }

  for (const doi of [...generations.keys()].sort((a, b) => a - b)) {
    const group = generations.get(doi)!;
    const isRoot = (id: string) => !hasParent.has(id) && !attached.has(id);
    const rank = (id: string) => {
      if (rootOrder?.size && isRoot(id)) return childRank.size;
      return childRank.get(id) ?? (children.has(id) || spouses.has(id) ? childRank.size : Infinity);
    };
    const houseRank = (id: string) => (isRoot(id) ? rootOrder?.get(id) ?? Infinity : Infinity);
    group.sort((a, b) =>
      rank(a.id) - rank(b.id) ||
      houseRank(a.id) - houseRank(b.id) ||
      a.ho_ten.localeCompare(b.ho_ten, "vi"),
    );
    for (const { id } of group) {
      if (attached.has(id)) continue;
      place(id);
      for (const spouse of spouses.get(id) ?? []) place(spouse);
    }
    for (const { id } of group) place(id);
  }
  return order;
}
