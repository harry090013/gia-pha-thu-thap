import {
  changes,
  memorial,
  parseDate,
  phone,
  progress,
  withPhone,
  type Info,
  type Person,
} from "./model.ts";
import { shrink } from "./images.ts";
import type { Family } from "./ui.ts";

export function edit(root: HTMLElement, p: Person, f: Family, saved: () => void) {
  const writable = p.nha_id === f.home;
  const form = document.createElement("form");
  const box = document.createElement("fieldset");
  box.disabled = !writable;
  const sections = new Map<keyof Info, HTMLElement>();
  const mark = (key: keyof Info, title: string) => {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const caption = document.createElement("label");
    caption.textContent = title;
    caption.htmlFor = key;
    wrap.append(caption);
    sections.set(key, wrap);
    box.append(wrap);
    return wrap;
  };
  function input(
    key: keyof Info,
    title: string,
    value: unknown = p[key],
    type = "text",
    hint = "",
  ) {
    const wrap = mark(key, title);
    const node = document.createElement("input");
    node.id = key;
    node.type = type;
    node.value = String(value ?? "");
    node.placeholder = hint;
    wrap.append(node);
    return node;
  }
  function select(key: "gioi_tinh" | "trang_thai", title: string, options: Record<string, string>) {
    const wrap = mark(key, title);
    const node = document.createElement("select");
    node.id = key;
    for (const [value, label] of Object.entries(options)) node.add(new Option(label, value));
    node.value = p[key] || "chua_ro";
    wrap.append(node);
    return node;
  }
  const name = input("ho_ten", "Họ tên");
  name.required = true;
  name.pattern = ".*\\S.*";
  const common = input("ten_thuong_goi", "Tên thường gọi");
  const sex = select("gioi_tinh", "Giới tính", { chua_ro: "Chưa rõ", nam: "Nam", nu: "Nữ" });
  const lunarBirth = p.ngay_sinh?.heLich === "Âm lịch";
  const birth = input(
    "ngay_sinh",
    lunarBirth ? "Ngày sinh âm lịch (đã có)" : "Ngày sinh dương lịch",
    p.ngay_sinh?.goc || p.nam_sinh,
    "text",
    "12/3/1980 hoặc 1980",
  );
  birth.readOnly = lunarBirth;
  const status = select("trang_thai", "Tình trạng", {
    chua_ro: "Chưa rõ",
    con_song: "Còn sống",
    da_mat: "Đã mất",
  });
  const death = input("nam_mat", "Năm mất", p.nam_mat, "text", "Ví dụ 1990");
  death.inputMode = "numeric";
  const anniversary = input(
    "ngay_mat_am",
    "Ngày giỗ âm lịch",
    p.ngay_mat_am?.goc ?? "",
    "text",
    "Ví dụ 15/7",
  );
  const leap = document.createElement("input");
  leap.type = "checkbox";
  leap.checked = !!p.ngay_mat_am?.nhuan;
  const leapLabel = document.createElement("label");
  leapLabel.append(leap, " Tháng nhuận");
  sections.get("ngay_mat_am")!.append(leapLabel);
  const grave = input("noi_an_tang", "Nơi an táng");
  const map = input("ban_do_mo", "Link bản đồ mộ", p.ban_do_mo, "text", "https://…");
  map.inputMode = "url";
  map.maxLength = 500;
  const home = input("que_quan", "Quê quán");
  const job = input("chuc_tuoc", "Chức tước");
  const tel = input("lien_he", "Số điện thoại", phone(p), "tel");
  const bio = document.createElement("textarea");
  bio.id = "tieu_su";
  bio.rows = 4;
  bio.placeholder = "Nơi ở, nghề nghiệp, việc đã làm…";
  bio.value = p.tieu_su ?? "";
  mark("tieu_su", "Tiểu sử ngắn (ghi cả nơi ở, nghề nghiệp)").append(bio);

  function images(key: "chan_dung" | "anh_mo", paths: string[], limit: number) {
    const wrap = mark(key, key === "chan_dung" ? "Ảnh chân dung (1 ảnh)" : "Ảnh mộ (tối đa 3 ảnh)");
    const slots = [...paths] as (File | string)[];
    const gallery = document.createElement("div");
    const picker = document.createElement("input");
    picker.id = key;
    picker.type = "file";
    picker.accept = "image/*";
    picker.multiple = limit > 1;
    const error = document.createElement("p");
    error.setAttribute("role", "alert");
    wrap.append(gallery, picker, error);
    function draw() {
      gallery.replaceChildren();
      picker.hidden = !writable || slots.length >= limit;
      if (!writable && !slots.length) gallery.textContent = "Chưa có ảnh";
      slots.forEach((item, i) => {
        const img = document.createElement("img");
        img.alt = "Ảnh " + (i + 1);
        if (typeof item === "string") {
          f.photo(item)
            .then((url) => (img.src = url))
            .catch(() => (img.alt = "Không tải được ảnh"));
        } else {
          const url = URL.createObjectURL(item);
          img.onload = img.onerror = () => URL.revokeObjectURL(url);
          img.src = url;
        }
        gallery.append(img);
        if (writable) {
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = "Bỏ ảnh " + (i + 1);
          remove.onclick = () => {
            slots.splice(i, 1);
            draw();
            refresh();
          };
          gallery.append(remove);
        }
      });
    }
    picker.onchange = () => {
      const selected = Array.from(picker.files ?? []);
      picker.value = "";
      if (selected.length + slots.length > limit) {
        error.textContent = "Chỉ chọn thêm tối đa " + (limit - slots.length) + " ảnh.";
        return;
      }
      error.textContent = "";
      slots.push(...selected);
      draw();
      refresh();
    };
    draw();
    return {
      count: () => slots.length,
      async upload() {
        for (let i = 0; i < slots.length; i++) {
          const item = slots[i];
          if (typeof item !== "string") slots[i] = await f.upload(await shrink(item));
        }
        return slots as string[];
      },
    };
  }
  const portrait = images("chan_dung", p.chan_dung ? [p.chan_dung] : [], 1);
  const graves = images("anh_mo", p.anh_mo ?? [], 3);
  const summary = document.createElement("p");
  function refresh() {
    const dead = status.value === "da_mat";
    for (const key of memorial) sections.get(key)!.hidden = !dead;
    const state = progress({ ...p, trang_thai: status.value });
    let done = 0;
    for (const [key, wrap] of sections) {
      if (wrap.hidden) continue;
      const val =
        key === "chan_dung"
          ? portrait.count()
          : key === "anh_mo"
            ? graves.count()
            : wrap
                .querySelector<
                  HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
                >("input,select,textarea")!
                .value.trim();
      const missing = !val || val === "chua_ro";
      wrap.classList.toggle("missing", missing);
      if (!missing) done++;
    }
    summary.textContent = "Đủ " + done + "/" + state.total + " mục. Ô vàng là mục còn thiếu.";
  }
  box.oninput = refresh;
  refresh();
  form.append(summary, box);
  root.append(form);
  if (!writable) return;

  const submit = document.createElement("button");
  submit.className = "primary";
  submit.textContent = "Lưu";
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  const bar = document.createElement("div");
  bar.className = "save";
  bar.append(message, submit);
  form.append(bar);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const next: Info = { ...p };
    const text = (node: HTMLInputElement | HTMLTextAreaElement) => node.value.trim().normalize();
    function set(
      key:
        | "ho_ten"
        | "ten_thuong_goi"
        | "que_quan"
        | "chuc_tuoc"
        | "tieu_su"
        | "gioi_tinh"
        | "trang_thai"
        | "noi_an_tang"
        | "ban_do_mo",
      value: string,
    ) {
      if (value !== (p[key] ?? (key === "gioi_tinh" || key === "trang_thai" ? "chua_ro" : "")))
        next[key] = value;
    }
    try {
      set("ho_ten", text(name));
      set("ten_thuong_goi", text(common));
      set("gioi_tinh", sex.value);
      set("trang_thai", status.value);
      set("que_quan", text(home));
      set("chuc_tuoc", text(job));
      set("tieu_su", text(bio));
      if (text(tel) !== phone(p)) next.lien_he = withPhone(p, text(tel));
      if (!lunarBirth && text(birth) !== String(p.ngay_sinh?.goc || p.nam_sinh || "")) {
        next.ngay_sinh = parseDate(text(birth));
        next.nam_sinh = next.ngay_sinh?.nam ?? null;
      }
      if (status.value === "da_mat") {
        if (text(death) && !/^[1-9]\d{3}$/.test(text(death)))
          throw new Error("Năm mất cần 4 chữ số.");
        next.nam_mat = Number(text(death)) || null;
        if (
          text(anniversary) !== (p.ngay_mat_am?.goc ?? "") ||
          leap.checked !== !!p.ngay_mat_am?.nhuan
        ) {
          next.ngay_mat_am = parseDate(text(anniversary), true, leap.checked);
        }
        set("noi_an_tang", text(grave));
        if (text(map) && text(map) !== p.ban_do_mo && !/^https:\/\/[^/\s]+/i.test(text(map)))
          throw new Error("Link bản đồ mộ cần bắt đầu bằng https:// và có tên miền.");
        set("ban_do_mo", text(map));
      }
    } catch (e) {
      message.textContent = (e as Error).message;
      return;
    }
    box.disabled = true;
    submit.disabled = true;
    const navigation = root.querySelectorAll<HTMLButtonElement>("button:not(form button)");
    navigation.forEach((button) => (button.disabled = true));
    message.textContent = "Đang lưu…";
    try {
      next.chan_dung = (await portrait.upload())[0] ?? null;
      if (status.value === "da_mat" && (p.anh_mo || graves.count()))
        next.anh_mo = await graves.upload();
      const rows = changes(p, next);
      if (!rows.length) {
        message.textContent = "Chưa có mục nào thay đổi.";
        return;
      }
      await f.save(rows);
      Object.assign(p, next);
      saved();
    } catch {
      message.textContent = "Chưa xác nhận được lần lưu. Kiểm tra kết nối và ảnh đã chọn.";
    } finally {
      box.disabled = false;
      submit.disabled = false;
      navigation.forEach((button) => (button.disabled = false));
    }
  };
}
