import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chronology, loginHint, when, type Draft } from "./memories.ts";

type PublicMemory = Omit<Draft, "nguoi_ids"> & { luc_dang: string };
const pageSize = 500;

export function publicClient(url: string, key: string) {
  // Không khởi tạo Auth hoặc đọc phiên đã lưu, kể cả khi người xem đã đăng nhập.
  return createClient(url, key, { accessToken: async () => null });
}

export async function readPublic(client: SupabaseClient) {
  const rows: PublicMemory[] = [];
  for (;;) {
    const { data, error } = await client
      .from("ky_uc_cong_khai")
      .select("tieu_de,tac_gia,nam,thang,ngay,khoang,luc_dang,noi_dung,anh")
      .order("nam", { nullsFirst: false })
      .order("id")
      .range(rows.length, rows.length + pageSize - 1);
    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01") return [];
      throw error;
    }
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export function publicPhoto(client: SupabaseClient, path: string) {
  if (!/^[a-z0-9_-]+\.(jpg|webp)$/i.test(path)) return;
  return client.storage.from("ky-uc-cong-khai").getPublicUrl(path).data.publicUrl;
}

function label<K extends keyof HTMLElementTagNameMap>(tag: K, text: string) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function article(client: SupabaseClient, row: PublicMemory) {
  const card = document.createElement("article");
  const posted = new Date(row.luc_dang).toLocaleDateString("vi-VN");
  const story = label("p", row.noi_dung);
  story.className = "story";
  card.append(
    label("h4", row.tieu_de),
    label("small", row.tac_gia + " · " + when(row) + " · Đăng ngày " + posted),
    story,
  );
  for (const photo of row.anh) {
    const src = publicPhoto(client, photo.path);
    if (!src) continue;
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.alt = photo.chu_thich || row.tieu_de;
    img.loading = "lazy";
    img.src = src;
    figure.append(img);
    if (photo.chu_thich) figure.append(label("figcaption", photo.chu_thich));
    card.append(figure);
  }
  return card;
}

export async function showPublic(root: HTMLElement, url: string, key: string) {
  document.title = "Ký ức xưa · Gia phả gia đình";
  let signedIn = false;
  try {
    signedIn = localStorage.getItem(loginHint) === "1";
  } catch {
    // Vẫn cho xem trang công khai khi lưu trữ bị chặn.
  }
  const login = label("button", signedIn ? "Về trang chính" : "Đăng nhập");
  login.onclick = () => (location.hash = signedIn ? "#ky-uc" : "");
  const list = label("section", "Đang tải ký ức…");
  list.className = "public-memories";
  root.replaceChildren(label("h1", "Ký ức xưa"), login, list);
  try {
    const client = publicClient(url, key);
    const groups = chronology(await readPublic(client));
    list.textContent = groups.size ? "" : "Chưa có ký ức công khai";
    for (const [decade, years] of groups) {
      list.append(label("h2", decade === null ? "Chưa rõ năm" : "Thập niên " + decade));
      for (const [year, items] of years) {
        if (year !== null) list.append(label("h3", String(year)));
        for (const row of items) list.append(article(client, row));
      }
    }
  } catch {
    list.textContent = "Không tải được ký ức công khai. Vui lòng thử lại sau.";
  }
}
