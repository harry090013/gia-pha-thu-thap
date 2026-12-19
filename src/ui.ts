import {
  chronology,
  filterMemories,
  suggestPeople,
  type TagPerson,
  when,
  validateDraft,
  noticeTarget,
  type Draft,
  type Memory,
  type Notice,
  type Photo,
} from "./memories.ts";
import { shrink } from "./images.ts";
import { nhacText, type Groups, type Group, type Reminder } from "./status.ts";
import { empty, parseDate, progress, type Change, type Person } from "./model.ts";
import { ageGuard, nameField, showSpouseGap } from "./form-checks.ts";
import { edit } from "./form.ts";
import { childForm, showNotes } from "./con-ngoai.ts";
import { canRemove, proposal, suggestName, type Proposal, type Sent } from "./events.ts";

import { treeOrder, type ParentLink, type Marriage } from "./order.ts";

export type { ParentLink, Marriage };
export type Family = {
  user: string;
  events: () => Promise<Sent[]>;
  propose: (row: Proposal) => Promise<void>;
  withdraw: (id: string) => Promise<void>;
  people: Map<string, Person>;
  pending: Pick<Change, "nguoi_id" | "muc" | "gia_tri_moi">[];
  home: string;
  houses: { id: string; thu_tu: number | null }[];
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
// Xác nhận ngay trên trang (bấm 2 lần) thay cho confirm(): trình duyệt có thể chặn hộp thoại.
export function confirmButton(text: string, ask: string, action: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const b = button(text, () => {
    if (b.dataset.armed !== "1") {
      b.dataset.armed = "1";
      b.textContent = ask;
      b.classList.add("danger");
      timer = setTimeout(reset, 5000);
      return;
    }
    reset();
    action();
  });
  function reset() {
    clearTimeout(timer);
    delete b.dataset.armed;
    b.textContent = text;
    b.classList.remove("danger");
  }
  return b;
}
// Thông báo ngắn trên trang thay cho alert().
export function toast(text: string) {
  document.querySelector(".toast")?.remove();
  const t = label("div", text);
  t.className = "toast";
  t.setAttribute("role", "status");
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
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
  function hint(p: Person) {
    const note = label(
      "small",
      "Thêm con của " + p.ho_ten + ". Muốn thêm anh chị em thì vào cha/mẹ của " + p.ho_ten + ".",
    );
    note.className = "child-hint";
    return note;
  }
  const name = (id: string) => f.people.get(id)?.ho_ten ?? id;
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
      button("Đề xuất sự kiện", () => showEvents(root, f, () => showList())),
    );
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Tìm theo tên…";
    search.setAttribute("aria-label", "Tìm theo tên");
    search.value = query;
    const list = document.createElement("div");
    const rootOrder = new Map<string, number>();
    for (const { id, thu_tu } of f.houses) {
      if (thu_tu != null) rootOrder.set(id, thu_tu);
    }
    const order = treeOrder(f.people, f.parents, f.marriages, rootOrder);
    const people = [...f.people.values()]
      .filter((p) => all || own(p))
      .sort((a, b) => order.get(a.id)! - order.get(b.id)!);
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
            hint(p),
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
        hint(p),
        button("+ Thêm vợ/chồng", () => add(p, true)),
      );
    root.append(links);
    edit(root, p, f, () => showList("Đã lưu thông tin của " + p.ho_ten + "."), detail);
    window.scrollTo(0, 0);
  }
  function add(parent: Person, spouse = false) {
    if (!own(parent)) return;
    const back = button("‹ Quay lại", () => detail(parent));
    if (childForm(parent, f.parents, spouse) === "con_ngoai") {
      root.replaceChildren(
        back,
        label("h1", "Con (cháu ngoại)"),
        label("p", "Con của " + parent.ho_ten),
      );
      showNotes(root, f, parent.id, () => {
        detail(parent);
        toast("Đã gửi đề xuất.");
      });
      window.scrollTo(0, 0);
      return;
    }
    root.replaceChildren(
      back,
      label("h1", spouse ? "Thêm vợ/chồng" : "Thêm con"),
      label("p", (spouse ? "Vợ/chồng của " : "Con của ") + parent.ho_ten),
    );
    const form = document.createElement("form");
    form.innerHTML = `<fieldset><label>Họ tên<input name="fullname" required pattern=".*\\S.*"></label>
 <label>Tên thường gọi<input name="common"></label>
 <label>Năm sinh (nên điền)<input name="year" inputmode="numeric" maxlength="4" pattern="[1-9][0-9]{3}" title="Nhập năm sinh gồm 4 chữ số"></label>
 <label>Giới tính<select name="sex"><option value="chua_ro">Chưa rõ</option><option value="nam">Nam</option><option value="nu">Nữ</option></select></label>
 ${spouse ? "" : '<label>Quan hệ<select name="kind"><option value="ruot">Con ruột</option><option value="nuoi">Con nuôi</option><option value="chua_ro">Chưa rõ</option></select></label>'}</fieldset>
 <p role="alert"></p><button class="primary">Lưu và mở phiếu</button>`;
    root.append(form);
    window.scrollTo(0, 0);
    const id = crypto.randomUUID();
    const relation = crypto.randomUUID();
    const submit = form.querySelector("button")!;
    const message = form.querySelector("p")!;
    const readName = nameField(form.querySelector<HTMLInputElement>('[name="fullname"]')!);
    const readCommon = nameField(form.querySelector<HTMLInputElement>('[name="common"]')!);
    const canSave = ageGuard(form, message, f, detail);
    if (spouse) showSpouseGap(form.querySelector<HTMLInputElement>('[name="year"]')!, [parent]);
    let created = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const value = (key: string) =>
        (form.elements.namedItem(key) as HTMLInputElement).value.trim().normalize();
      const birth = parseDate(value("year"));
      const child = {
        ...empty,
        id,
        nha_id: f.home,
        doi: parent.doi + (spouse ? 0 : 1),
        ho_ten: readName(),
        ten_thuong_goi: readCommon() || null,
        ngay_sinh: birth,
        nam_sinh: birth?.nam ?? null,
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
      if (link.child_id !== undefined && !canSave(child, [link])) return;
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

function showEvents(root: HTMLElement, f: Family, back: () => void) {
  const form = document.createElement("form");
  form.style.fontSize = "1.125rem";
  form.innerHTML = `<fieldset>
    <label>Loại<select name="loai"><option value="gio">Giỗ</option>
    <option value="hop_ho">Họp họ</option><option value="le">Lễ</option>
    <option value="khac">Khác</option></select></label>
    <label>Liên quan đến ai<select name="nguoi_id"><option value="">Không chọn</option></select></label>
    <label>Tên sự kiện<input name="ten" maxlength="160" required></label>
    <div class="calendar-row">
    <label>Lịch<select name="he_lich"><option value="am">Âm lịch</option>
    <option value="duong">Dương lịch</option></select></label>
    <label>Lặp lại<select name="lap_lai"><option value="hang_nam">Hằng năm</option>
    <option value="mot_lan">Một lần</option></select></label>
    </div>
    <label><input type="checkbox" name="nhuan"> Tháng nhuận</label>
    <div class="date-row">
    <label>Ngày<input name="ngay" inputmode="numeric" maxlength="2" required></label>
    <label>Tháng<input name="thang" inputmode="numeric" maxlength="2" required></label>
    <label>Năm<input name="nam" inputmode="numeric" maxlength="4" aria-describedby="year-hint"></label>
    </div>
    <small id="year-hint">Cần điền năm cho sự kiện một lần.</small>
    <details><summary>Thêm chi tiết (không bắt buộc)</summary>
    <label>Địa điểm<input name="dia_diem" maxlength="250"></label>
    <label>Giờ<input name="gio" maxlength="40" placeholder="Ví dụ 08:30"></label>
    <label>Ghi chú<textarea name="ghi_chu" maxlength="2000"></textarea></label>
    </details>
    <button class="primary" type="submit">Gửi đề xuất</button></fieldset>`;
  const field = (key: string) =>
    form.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement;
  const person = field("nguoi_id") as HTMLSelectElement;
  for (const p of [...f.people.values()]
    .filter((p) => p.nha_id === f.home)
    .sort((a, b) => a.ho_ten.localeCompare(b.ho_ten, "vi"))) {
    person.add(new Option(p.ho_ten + " · Đời " + p.doi, p.id));
  }
  let previous = "";
  function syncLeap() {
    const leap = field("nhuan") as HTMLInputElement;
    leap.disabled = field("he_lich").value !== "am";
    if (leap.disabled) leap.checked = false;
    leap.closest("label")!.hidden = leap.disabled;
  }
  field("he_lich").onchange = syncLeap;
  person.onchange = field("loai").onchange = () => {
    const kind = field("loai").value;
    const title = field("ten");
    const next = suggestName(title.value, previous, f.people.get(person.value)?.ho_ten ?? "", kind);
    title.value = next.name;
    previous = next.suggestion;
    if (kind === "gio" && person.value) {
      field("he_lich").value = "am";
      field("lap_lai").value = "hang_nam";
      syncLeap();
    }
  };
  const status = label("p", "");
  status.setAttribute("role", "status");
  const list = document.createElement("div");
  root.replaceChildren(
    button("← Quay lại", back),
    label("h1", "Đề xuất sự kiện"),
    form,
    status,
    label("h2", "Đề xuất của nhà mình"),
    list,
  );
  let version = 0;
  async function refresh() {
    const request = ++version;
    list.textContent = "Đang tải…";
    try {
      const rows = await f.events();
      if (request !== version) return;
      list.textContent = rows.length ? "" : "Chưa có đề xuất.";
      for (const row of rows.sort((a, b) => b.luc_tao.localeCompare(a.luc_tao))) {
        const card = document.createElement("article");
        const date = [row.ngay, row.thang, row.nam].filter(Boolean).join("/");
        const calendar = row.he_lich === "am" ? "âm lịch" : "dương lịch";
        card.append(
          label("h3", row.ten),
          label(
            "p",
            [
              date,
              calendar,
              row.nhuan && "tháng nhuận",
              row.lap_lai === "hang_nam" ? "Hằng năm" : "Một lần",
              row.gio,
              row.dia_diem,
            ]
              .filter(Boolean)
              .join(" · "),
          ),
          label("strong", row.da_nhap ? "Đã nhập" : "Chờ Quang Hiếu duyệt"),
        );
        if (canRemove(row, f.user)) {
          const remove = confirmButton("Xoá đề xuất", "Bấm lần nữa để xoá", async () => {
            remove.disabled = true;
            try {
              await f.withdraw(row.id);
              card.remove();
              if (!list.childElementCount) list.textContent = "Chưa có đề xuất.";
            } catch {
              card.append(
                label("p", "Không xoá được. Hãy tải lại danh sách để kiểm tra trạng thái."),
                button("Tải lại", refresh),
              );
            }
          });
          card.append(document.createElement("br"), remove);
        }
        list.append(card);
      }
    } catch {
      if (request !== version) return;
      list.replaceChildren(label("p", "Không tải được đề xuất."), button("Thử lại", refresh));
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    const fields = form.querySelector("fieldset")!;
    if (fields.disabled) return;
    let row: Proposal;
    try {
      row = proposal(new FormData(form), f.people, f.home);
    } catch (error) {
      status.textContent = (error as Error).message;
      return;
    }
    fields.disabled = true;
    status.textContent = "Đang gửi…";
    try {
      await f.propose(row);
      form.reset();
      previous = "";
      syncLeap();
      status.textContent = "Đã gửi đề xuất. Chờ Quang Hiếu duyệt.";
      void refresh();
    } catch {
      status.textContent = "Không gửi được đề xuất. Hãy kiểm tra kết nối và thử lại.";
    } finally {
      fields.disabled = false;
    }
  };
  void refresh();
}

const statusTitles = { cho: "Chờ duyệt", da_duyet: "Đã duyệt", tu_choi: "Bị từ chối" };
const shortDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
});

export function showProposals(
  root: HTMLElement,
  groups: Groups,
  info: Reminder,
  remind: () => Promise<Reminder>,
  fail: (error: unknown) => void,
) {
  const action = button(
    "",
    async () => {
      action.disabled = true;
      action.textContent = "Đang gửi lời nhắc…";
      try {
        update(await remind());
      } catch (error) {
        fail(error);
      }
    },
    "primary",
  );
  function update(data: Reminder) {
    const next = nhacText(data);
    action.disabled = !next.enabled;
    action.textContent = next.label;
  }
  update(info);
  action.setAttribute("aria-live", "polite");
  root.replaceChildren(label("h2", "Đề xuất của tôi"), action);
  function card(group: Group) {
    const row = document.createElement("article");
    const state = group.partial ? "Đã duyệt một phần" : statusTitles[group.trang_thai];
    row.append(label("strong", group.name), label("p", group.items.join(", ")));
    const dates = ["Gửi ngày " + shortDate.format(new Date(group.sent))];
    if (group.luc_duyet || group.trang_thai !== "cho") {
      dates.push(
        state + (group.luc_duyet ? " ngày " + shortDate.format(new Date(group.luc_duyet)) : ""),
      );
    }
    row.append(label("small", dates.join(" · ")));
    if (group.choCapNhat) row.append(label("p", "Đã duyệt, sẽ hiện ở lần cập nhật bản phả tới"));
    for (const reason of group.reasons) {
      const note = label(
        "p",
        (group.partial || group.trang_thai === "tu_choi" ? "Lý do từ chối — " : "") + reason,
      );
      note.className = "proposal-note";
      row.append(note);
    }
    return row;
  }
  for (const state of ["cho", "da_duyet", "tu_choi"] as const) {
    const list = groups[state];
    root.append(label("h3", statusTitles[state] + " (" + list.length + ")"));
    for (const group of list) root.append(card(group));
  }
  const history = document.createElement("details");
  history.append(label("summary", "Lịch sử (" + groups.lich_su.length + ")"));
  for (const group of groups.lich_su) history.append(card(group));
  root.append(history);
}

type MemoryView = {
  people: TagPerson[];
  user: string;
  names: Map<string, string>;
  urls: Map<string, string>;
  reasons: Map<string, string>;
  save: (draft: Draft, images: Map<string, Blob>, original?: Memory) => Promise<void>;
  remove: (original: Memory) => Promise<void>;
};
function memoryImage(url: string, alt: string) {
  const img = document.createElement("img");
  img.src = url;
  img.alt = alt;
  return img;
}
function heading(root: HTMLElement, row: Memory, v: MemoryView) {
  root.append(label("strong", row.tieu_de), label("small", row.tac_gia + " · " + when(row)));
  if (row.nguoi_dang !== v.user) return;
  if (row.trang_thai === "cho") root.append(label("small", "Chờ duyệt"));
  if (row.trang_thai === "tu_choi") {
    const reason = v.reasons.get(row.id);
    root.append(label("small", "Bị từ chối" + (reason ? " · " + reason : "")));
  }
}
export function showMemories(root: HTMLElement, rows: Memory[], v: MemoryView) {
  root.innerHTML =
    '<h1>Ký ức gia đình</h1><p>Những câu chuyện cả nhà cùng viết — bài đã duyệt ai trong nhà cũng đọc được</p><a href="#ky-uc-xua">Ký ức xưa</a><div class="memory-filters"><input type="search" aria-label="Người được gắn tên" placeholder="Người được gắn tên"><input type="search" aria-label="Tác giả" placeholder="Tác giả"></div>';
  root
    .querySelector("h1")!
    .after(button("Viết ký ức", () => (location.hash = "ky-uc/viet"), "primary"));
  const [person, author] = root.querySelectorAll("input");
  const list = document.createElement("div");
  root.append(list);
  function render() {
    list.replaceChildren();
    const groups = chronology(filterMemories(rows, v.names, person.value, author.value));
    if (!groups.size)
      list.textContent = rows.length ? "Không tìm thấy bài phù hợp." : "Chưa có ký ức.";
    for (const [decade, years] of groups) {
      list.append(label("h2", decade === null ? "Chưa rõ năm" : "Thập niên " + decade));
      for (const [year, items] of years) {
        if (year !== null) list.append(label("h3", String(year)));
        for (const row of items) {
          const card = button("", () => (location.hash = "ky-uc/" + row.id), "memory-card");
          const url = v.urls.get(row.anh[0]?.path);
          if (url) {
            const img = memoryImage(url, "");
            img.loading = "lazy";
            card.append(img);
          }
          heading(card, row, v);
          list.append(card);
        }
      }
    }
  }
  person.oninput = author.oninput = render;
  render();
}
function toList() {
  location.hash = "ky-uc";
}
export function showMemory(root: HTMLElement, row: Memory, v: MemoryView) {
  root.replaceChildren(button("‹ Ký ức", toList));
  const article = document.createElement("article");
  heading(article, row, v);
  const story = label("p", row.noi_dung);
  story.className = "story";
  article.append(story);
  if (row.nguoi_ids.length)
    article.append(
      label(
        "p",
        "Gắn tên · " + row.nguoi_ids.map((id) => v.names.get(id) || "Chưa rõ tên").join(", "),
      ),
    );
  for (const p of row.anh) {
    const figure = document.createElement("figure");
    const url = v.urls.get(p.path);
    figure.append(
      url ? memoryImage(url, p.chu_thich) : "Không tải được ảnh.",
      label("figcaption", p.chu_thich),
    );
    article.append(figure);
  }
  root.append(article);
  if (row.nguoi_dang === v.user && row.trang_thai === "cho") {
    const status = label("p", "");
    status.setAttribute("role", "status");
    const remove = confirmButton("Xoá bài", "Bấm lần nữa để xoá bài và ảnh", async () => {
      remove.disabled = true;
      status.textContent = "Đang xoá…";
      try {
        await v.remove(row);
      } catch {
        status.textContent = "Không xoá được bài. Hãy tải lại và kiểm tra trạng thái.";
        remove.disabled = false;
      }
    });
    root.append(status);
    root.append(
      button("Sửa bài", () => writeMemory(root, v, row)),
      " ",
      remove,
    );
  }
}
export function showNotices(root: HTMLElement, rows: Notice[]) {
  root.replaceChildren(label("h1", "Thông báo"));
  if (!rows.length) root.append("Chưa có thông báo.");
  for (const row of rows) {
    const link = button(row.tieu_de, () => (location.hash = row.lien_ket), "memory-card");
    link.disabled = !noticeTarget(row.lien_ket);
    link.append(label("small", new Date(row.luc).toLocaleString("vi-VN")));
    root.append(link);
  }
}

export function writeMemory(root: HTMLElement, v: MemoryView, row?: Memory) {
  root.innerHTML = `<h1></h1><form><fieldset>
 <label>Tác giả<input name="author" list="last-author" autocomplete="off" required></label><datalist id="last-author"></datalist>
 <label>Tiêu đề<input name="title" required></label>
 <div class="memory-date">
 <label>Năm<input type="number" inputmode="numeric" name="year" min="1" max="9999"></label>
 <label>Tháng<input type="number" inputmode="numeric" name="month" min="1" max="12"></label>
 <label>Ngày<input type="number" inputmode="numeric" name="day" min="1" max="31"></label></div>
 <label><input type="checkbox" name="approx"> Khoảng</label>
 <label>Nội dung<textarea rows="7"></textarea></label>
 <label>Gắn tên (tối đa 20 người)<input type="search" placeholder="Tìm tên không dấu"></label>
 <div class="matches"></div><div class="tags"></div>
 <label>Ảnh (tối đa 10)<input type="file" accept="image/*" multiple></label>
 <div class="photos"></div><p role="status"></p><button class="primary" type="submit">Lưu</button>
 </fieldset></form>`;
  const form = root.querySelector("form")!;
  const fields = form.querySelector("fieldset")!;
  const status = form.querySelector("p")!;
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const body = form.querySelector("textarea")!;
  const authorKey = "gp.kyUc.tacGia." + v.user;
  root.querySelector("h1")!.textContent = row ? "Sửa ký ức" : "Viết ký ức";
  const back = button("‹ Quay lại", () => (row ? showMemory(root, row, v) : toList()));
  root.prepend(back);
  window.scrollTo(0, 0);
  try {
    const last = localStorage.getItem(authorKey);
    if (last) form.querySelector("datalist")!.append(new Option(last, last));
  } catch {
    /* Không lưu gợi ý trên máy này. */
  }
  input("author").value = row?.tac_gia ?? "";
  input("title").value = row?.tieu_de ?? "";
  input("year").value = String(row?.nam ?? "");
  input("month").value = String(row?.thang ?? "");
  input("day").value = String(row?.ngay ?? "");
  input("approx").checked = row?.khoang ?? false;
  body.value = row?.noi_dung ?? "";
  const ids = new Set(row?.nguoi_ids);
  const search = form.querySelector<HTMLInputElement>('[type="search"]')!;
  const tags = form.querySelector<HTMLElement>(".tags")!;
  const matches = form.querySelector<HTMLElement>(".matches")!;
  function renderTags() {
    tags.replaceChildren();
    for (const id of ids)
      tags.append(
        button((v.names.get(id) || "Chưa rõ tên") + " ×", () => {
          ids.delete(id);
          renderTags();
        }),
      );
    matches.replaceChildren();
    if (!search.value.trim() || ids.size >= 20) return;
    for (const { id, label } of suggestPeople(v.people, search.value, ids)) {
      matches.append(
        button(label, () => {
          ids.add(id);
          search.value = "";
          renderTags();
        }),
      );
    }
    if (!matches.childElementCount) matches.textContent = "Không tìm thấy tên.";
  }
  search.oninput = renderTags;
  search.onkeydown = (e) => {
    if (e.key === "Enter") e.preventDefault();
  };
  renderTags();
  const photos = form.querySelector<HTMLElement>(".photos")!;
  const picker = form.querySelector<HTMLInputElement>('[type="file"]')!;
  const images = new Map<string, Blob>();
  const items: Photo[] = row?.anh.map((p) => ({ ...p })) ?? [];
  function renderPhotos() {
    photos.replaceChildren();
    items.forEach((p, i) => {
      const figure = document.createElement("figure");
      const blob = images.get(p.path);
      const url = blob ? URL.createObjectURL(blob) : v.urls.get(p.path);
      if (url) {
        const img = memoryImage(url, "Ảnh " + (i + 1));
        if (blob) img.onload = img.onerror = () => URL.revokeObjectURL(url);
        figure.append(img);
      }
      const caption = label("label", "Chú thích ảnh " + (i + 1));
      const text = document.createElement("input");
      text.value = p.chu_thich;
      text.oninput = () => (p.chu_thich = text.value);
      caption.append(text);
      figure.append(caption);
      function move(to: number) {
        items.splice(i, 1);
        items.splice(to, 0, p);
        renderPhotos();
      }
      if (i > 0) figure.append(button("↑ Lên", () => move(i - 1)));
      if (i + 1 < items.length) figure.append(button("↓ Xuống", () => move(i + 1)));
      figure.append(
        button("Xoá ảnh", () => {
          items.splice(i, 1);
          images.delete(p.path);
          renderPhotos();
        }),
      );
      photos.append(figure);
    });
  }
  renderPhotos();
  picker.onchange = async () => {
    const files = Array.from(picker.files ?? []);
    picker.value = "";
    if (files.length + items.length > 10) {
      status.textContent = "Tối đa 10 ảnh.";
      return;
    }
    fields.disabled = true;
    status.textContent = "Đang thu nhỏ ảnh…";
    try {
      for (const file of files) {
        const blob = await shrink(file);
        const path = crypto.randomUUID();
        images.set(path, blob);
        items.push({ path, chu_thich: "" });
      }
      status.textContent = "";
    } catch {
      status.textContent = "Không xử lý được ảnh. Hãy kiểm tra các ảnh đã chọn.";
    } finally {
      fields.disabled = false;
      renderPhotos();
    }
  };
  const number = (name: string) => (input(name).value ? input(name).valueAsNumber : null);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (fields.disabled) return;
    const draft: Draft = {
      tac_gia: input("author").value.trim().normalize(),
      tieu_de: input("title").value.trim().normalize(),
      noi_dung: body.value.normalize(),
      nam: number("year"),
      thang: number("month"),
      ngay: number("day"),
      khoang: input("approx").checked,
      nguoi_ids: [...ids],
      anh: items.map((p) => ({ ...p, chu_thich: p.chu_thich.normalize() })),
    };
    status.textContent = validateDraft(draft);
    if (status.textContent) return;
    back.disabled = true;
    fields.disabled = true;
    status.textContent = "Đang lưu…";
    try {
      await v.save(draft, images, row);
      try {
        localStorage.setItem(authorKey, draft.tac_gia);
      } catch {
        /* Gợi ý không bắt buộc. */
      }
    } catch {
      status.textContent = "Chưa lưu được. Hãy kiểm tra kết nối và trạng thái bài.";
      back.disabled = false;
      fields.disabled = false;
    }
  };
}
