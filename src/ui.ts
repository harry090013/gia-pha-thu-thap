import { empty, progress, type Change, type Person } from "./model.ts";
import { edit } from "./form.ts";

export type ParentLink = { parent_id: string; child_id: string; thu_tu: number; loai: string };
export type Marriage = { a: string; b: string };
export type Family = {
  people: Map<string, Person>;
  home: string;
  parents: ParentLink[];
  marriages: Marriage[];
  save: (rows: Change[]) => Promise<void>;
  add: (
    person: Person,
    link: (ParentLink | Marriage) & { id: string },
    onPersonSaved: () => void,
  ) => Promise<void>;
  photo: (path: string) => Promise<string>;
  upload: (blob: Blob) => Promise<string>;
};

export function button(text: string, action: () => void, style = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.className = style;
  b.onclick = action;
  return b;
}
export function label(tag: string, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
export function showFamily(app: HTMLElement, f: Family, person = "") {
  let all = false;
  let query = "";
  let scroll = 0;
  const root = document.createElement("div");
  app.replaceChildren(root);
  const own = (p: Person) => p.nha_id === f.home;
  const name = (id: string) => f.people.get(id)?.ho_ten ?? id;
  const sort = (a: Person, b: Person) => a.doi - b.doi || a.ho_ten.localeCompare(b.ho_ten, "vi");
  function showList(notice = "") {
    root.replaceChildren();
    const nav = document.createElement("nav");
    function switchTab(value: boolean) {
      all = value;
      query = "";
      scroll = 0;
      showList();
    }
    nav.append(
      button("Nhà mình", () => switchTab(false), all ? "" : "primary"),
      button("Cả cây", () => switchTab(true), all ? "primary" : ""),
    );
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Tìm theo tên…";
    search.setAttribute("aria-label", "Tìm theo tên");
    search.value = query;
    const list = document.createElement("div");
    const people = [...f.people.values()].filter((p) => all || own(p)).sort(sort);
    root.append(nav, label("h1", all ? "Cả cây gia phả" : "Nhà " + name(f.home)), search);
    if (!all && people.length) {
      const values = people.map(progress);
      const done = values.reduce((n, v) => n + v.done, 0),
        total = values.reduce((n, v) => n + v.total, 0);
      const pct = Math.round((done * 100) / total);
      const ring = label("span", pct + "%");
      ring.className = "ring";
      ring.style.setProperty("--done", pct + "%");
      const row = label("p", " mục đã đủ trong nhà");
      row.prepend(ring, document.createTextNode(done + "/" + total));
      root.append(row);
    }
    if (notice) {
      const message = label("p", (notice.startsWith("Đã") ? "✓ " : "") + notice);
      message.setAttribute("role", "status");
      root.append(message);
    }
    root.append(list);
    function filter() {
      list.replaceChildren();
      let generation = 0;
      for (const p of people) {
        const term = query.trim().normalize().toLowerCase();
        if (![p.ho_ten, p.ten_thuong_goi].some((s) => s?.toLowerCase().includes(term))) continue;
        if (generation !== p.doi) {
          generation = p.doi;
          list.append(label("h2", "Đời " + generation));
        }
        const card = document.createElement("article");
        const open = () => {
          scroll = window.scrollY;
          detail(p);
        };
        const b = button("", open, "person");
        b.append(label("strong", p.ho_ten));
        if (p.ten_thuong_goi) b.append(label("span", p.ten_thuong_goi));
        if (all)
          b.append(
            label("small", "Nhà " + name(p.nha_id) + (own(p) ? " • Nhà mình" : " • Chỉ xem")),
          );
        const { done, total } = progress(p);
        const meter = document.createElement("progress");
        meter.max = total;
        meter.value = done;
        meter.setAttribute("aria-label", "Đã đủ " + done + " trên " + total + " mục");
        b.append(meter, label("small", "Đủ " + done + "/" + total + " mục"));
        card.append(b);
        if (own(p))
          card.append(
            button(
              "+ Thêm con",
              () => {
                scroll = window.scrollY;
                add(p);
              },
              "plus",
            ),
          );
        list.append(card);
      }
      if (!generation) list.append(label("p", "Không tìm thấy người phù hợp."));
    }
    search.oninput = () => {
      query = search.value;
      filter();
    };
    filter();
    window.scrollTo(0, scroll);
  }
  function detail(p: Person, notice = "") {
    root.replaceChildren(
      button("‹ Danh sách", () => showList()),
      label("h1", p.ho_ten),
      label("small", "Đời " + p.doi + " • Nhà " + name(p.nha_id) + (own(p) ? "" : " • Chỉ xem")),
    );
    if (notice) root.append(label("p", notice));
    const links = document.createElement("section");
    links.className = "links";
    function group(title: string, ids: string[]) {
      if (!ids.length) return;
      const line = document.createElement("div");
      line.append(label("strong", title));
      for (const id of ids) {
        const relative = f.people.get(id);
        if (relative) line.append(button(relative.ho_ten, () => detail(relative)));
      }
      links.append(line);
    }
    group(
      "Cha mẹ",
      f.parents.filter((r) => r.child_id === p.id).map((r) => r.parent_id),
    );
    group(
      "Vợ chồng",
      f.marriages
        .filter((r) => r.a === p.id || r.b === p.id)
        .map((r) => (r.a === p.id ? r.b : r.a)),
    );
    group(
      "Con",
      f.parents
        .filter((r) => r.parent_id === p.id)
        .sort((a, b) => a.thu_tu - b.thu_tu)
        .map((r) => r.child_id),
    );
    if (own(p))
      links.append(
        button("+ Thêm con", () => add(p)),
        button("+ Thêm vợ/chồng", () => add(p, true)),
      );
    root.append(links);
    edit(root, p, f, () => showList("Đã lưu thông tin của " + p.ho_ten + "."));
    window.scrollTo(0, 0);
  }
  function add(parent: Person, spouse = false) {
    if (!own(parent)) return;
    const back = button("‹ Quay lại", () => detail(parent));
    root.replaceChildren(
      back,
      label("h1", spouse ? "Thêm vợ/chồng" : "Thêm con"),
      label("p", (spouse ? "Vợ/chồng của " : "Con của ") + parent.ho_ten),
    );
    const form = document.createElement("form");
    form.innerHTML = `<fieldset><label>Họ tên<input name="fullname" required pattern=".*\\S.*"></label>
 <label>Giới tính<select name="sex"><option value="chua_ro">Chưa rõ</option><option value="nam">Nam</option><option value="nu">Nữ</option></select></label>
 ${spouse ? "" : '<label>Quan hệ<select name="kind"><option value="ruot">Con ruột</option><option value="nuoi">Con nuôi</option><option value="chua_ro">Chưa rõ</option></select></label>'}</fieldset>
 <p role="alert"></p><button class="primary">Lưu và mở phiếu</button>`;
    root.append(form);
    window.scrollTo(0, 0);
    const id = crypto.randomUUID();
    const relation = crypto.randomUUID();
    const submit = form.querySelector("button")!;
    const message = form.querySelector("p")!;
    let created = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const value = (key: string) =>
        (form.elements.namedItem(key) as HTMLInputElement).value.trim().normalize();
      const child = {
        ...empty,
        id,
        nha_id: f.home,
        doi: parent.doi + (spouse ? 0 : 1),
        ho_ten: value("fullname"),
        gioi_tinh: value("sex"),
      };
      const siblings = f.parents.filter((r) => r.parent_id === parent.id);
      const link = spouse
        ? {
            id: relation,
            a: parent.id,
            b: id,
            thu_tu: 1 + f.marriages.filter((r) => r.a === parent.id || r.b === parent.id).length,
            vai_tro: "phoi_ngau",
          }
        : {
            id: relation,
            parent_id: parent.id,
            child_id: id,
            loai: value("kind"),
            thu_tu: 1 + Math.max(0, ...siblings.map((r) => r.thu_tu)),
          };
      back.disabled = true;
      form.querySelector("fieldset")!.disabled = true;
      submit.disabled = true;
      message.textContent = "Đang lưu…";
      try {
        await f.add(child, link, () => {
          created = true;
        });
        f.people.set(id, child);
        if (link.child_id !== undefined) f.parents.push(link);
        else f.marriages.push(link);
        detail(child, "Đã thêm. Có thể điền tiếp các mục bên dưới.");
      } catch {
        message.textContent =
          (created
            ? "Đã có người mới, chưa xác nhận được quan hệ. "
            : "Chưa xác nhận được việc thêm người. ") + "Giữ trang này và thử lại để tránh trùng.";
        submit.textContent = "Thử lại";
        submit.disabled = false;
        back.disabled = false;
      }
    };
  }
  const target = person ? f.people.get(person) : undefined;
  if (target) detail(target);
  else showList(person ? "Chưa có người này trong phần Bổ sung." : "");
}
