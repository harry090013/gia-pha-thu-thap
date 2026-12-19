import type { Change, Person } from "./model.ts";
import type { Family } from "./ui.ts";

export function childForm(parent: Person, parents: Family["parents"], spouse: boolean) {
  return !spouse && parent.gioi_tinh === "nu" && parents.some((r) => r.child_id === parent.id)
    ? "con_ngoai"
    : "person";
}

export function available(id: string, pending: Family["pending"]) {
  let left = 30;
  for (const row of pending)
    if (row.nguoi_id === id && row.muc === "con_ngoai" && Array.isArray(row.gia_tri_moi))
      left -= row.gia_tri_moi.length;
  return Math.max(0, left);
}

export function proposal(id: string, rows: FormData[], limit: number): Change {
  if (!rows.length || rows.length > limit) throw Error("Số dòng cháu ngoại không hợp lệ.");
  const gia_tri_moi = rows.map((data) => {
    const read = (key: string) =>
      String(data.get(key) ?? "")
        .trim()
        .normalize("NFC");
    const hoTen = read("fullname");
    const year = read("year");
    const ghiChu = read("note");
    if (!hoTen || [...hoTen].length > 120) throw Error("Họ tên cần từ 1 đến 120 ký tự.");
    if (year && (!/^[0-9]{1,4}$/.test(year) || !Number(year)))
      throw Error("Năm sinh phải từ 1 đến 9999.");
    if ([...ghiChu].length > 300) throw Error("Ghi chú tối đa 300 ký tự.");
    return { hoTen, ...(year && { namSinh: Number(year) }), ...(ghiChu && { ghiChu }) };
  });
  return { nguoi_id: id, muc: "con_ngoai", gia_tri_cu: null, gia_tri_moi };
}

function readRow(row: Element) {
  const data = new FormData();
  for (const input of row.querySelectorAll("input,textarea")) {
    const field = input as HTMLInputElement | HTMLTextAreaElement;
    data.set(field.name, field.value);
  }
  return data;
}

export function showNotes(root: HTMLElement, family: Family, id: string, done: () => void) {
  const limit = available(id, family.pending);
  const form = document.createElement("form");
  root.append(form);
  if (!limit) {
    form.textContent = "Đã đủ 30 dòng chờ duyệt.";
    return;
  }
  form.innerHTML = `<div></div><button type="button">+ Thêm dòng</button>
    <p role="alert"></p><button class="primary" type="submit">Gửi đề xuất</button>`;
  const list = form.querySelector("div")!;
  const add = form.querySelector("button")!;
  const message = form.querySelector("p")!;
  function sync() {
    add.disabled = list.childElementCount >= limit;
    list.querySelectorAll("button").forEach((b) => (b.hidden = list.childElementCount === 1));
  }
  function append() {
    const row = document.createElement("fieldset");
    row.innerHTML = `<label>Họ tên<input name="fullname" required maxlength="120"></label>
      <label>Năm sinh (tuỳ chọn)<input name="year" maxlength="4" inputmode="numeric"></label>
      <label>Ghi chú (tuỳ chọn)<textarea name="note" maxlength="300"></textarea></label>
      <button type="button">Bỏ dòng</button>`;
    row.querySelector("button")!.onclick = () => {
      row.remove();
      sync();
    };
    list.append(row);
    sync();
  }
  add.onclick = append;
  append();
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (form.inert) return;
    form.inert = true;
    try {
      const change = proposal(id, Array.from(list.children, readRow), limit);
      await family.save([change]);
      family.pending.push(change);
      done();
    } catch (error) {
      message.textContent =
        error instanceof Error ? error.message : "Chưa gửi được đề xuất. Hãy thử lại.";
      form.inert = false;
    }
  };
}
