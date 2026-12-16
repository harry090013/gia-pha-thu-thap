import { createClient } from "@supabase/supabase-js";
import { fields, loginEmail, overlay, type Person } from "./model.ts";
import { showFamily, type Family, type ParentLink, type Marriage } from "./ui.ts";
import "./style.css";

const app = document.querySelector<HTMLElement>("#app")!;
const logout = document.querySelector<HTMLButtonElement>("#logout")!;
const env = import.meta.env;
const url = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  env.VITE_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key)
  app.textContent = "Chưa cấu hình kết nối. Vui lòng báo Harry kiểm tra hai biến VITE_SUPABASE.";
else start();

function start() {
  const client = createClient(url, key, { auth: { detectSessionInUrl: false } });
  const bucket = client.storage.from("anh-gia-pha");
  let active: string | undefined;

  async function read<T>(table: string, columns: string, pending = false) {
    const result: T[] = [];
    // Phân trang theo thứ tự ổn định kể cả khi nhiều mục lưu cùng lúc.
    for (;;) {
      let query = client.from(table).select(columns);
      if (pending) query = query.eq("da_nhap", false).order("luc_sua");
      const { data, error } = await query.order("id").range(result.length, result.length + 499);
      if (error) throw error;
      if (!data.length) return result;
      result.push(...(data as unknown as T[]));
      if (data.length < 500) return result;
    }
  }
  async function ensureRow(table: string, row: { id: string }) {
    const { data, error } = await client.from(table).select("id").eq("id", row.id).maybeSingle();
    if (error) throw error;
    if (!data) {
      const inserted = await client.from(table).insert(row);
      if (inserted.error) throw inserted.error;
    }
  }
  async function open(user: string) {
    active = user;
    logout.hidden = false;
    app.textContent = "Đang tải gia phả…";
    try {
      const { data, error } = await client
        .from("dai_dien")
        .select("nha_id")
        .eq("user_id", user)
        .maybeSingle();
      if (error) throw error;
      if (user !== active) return;
      if (!data) {
        app.textContent = "Tài khoản chưa được gắn với nhà. Vui lòng liên hệ Harry.";
        return;
      }
      const [people, parents, marriages, pending] = await Promise.all([
        read<Person>("nguoi", ["id", "nha_id", "doi", ...fields].join(",")),
        read<ParentLink>("quan_he", "parent_id,child_id,thu_tu,loai"),
        read<Marriage>("hon_phoi", "a,b"),
        read<Parameters<typeof overlay>[1][number]>("thay_doi", "nguoi_id,muc,gia_tri_moi", true),
      ]);
      if (user !== active) return;
      const family: Family = {
        home: data.nha_id,
        people: overlay(people, pending),
        parents,
        marriages,
        async save(rows) {
          const { error } = await client.from("thay_doi").insert(rows);
          if (error) throw error;
        },
        async add(person, link, linked) {
          await ensureRow("nguoi", person);
          linked();
          await ensureRow("child_id" in link ? "quan_he" : "hon_phoi", link);
        },
        async upload(blob) {
          const path = data!.nha_id + "/" + crypto.randomUUID() + ".jpg";
          const { error } = await bucket.upload(path, blob, {
            contentType: "image/jpeg",
            upsert: false,
          });
          if (error) throw error;
          return path;
        },
        async photo(path) {
          const { data, error } = await bucket.createSignedUrl(path, 600);
          if (error) throw error;
          return data.signedUrl;
        },
      };
      showFamily(app, family);
    } catch {
      if (active !== user) return;
      app.innerHTML = "<p>Không tải được gia phả. Kiểm tra kết nối.</p><button>Thử lại</button>";
      app.querySelector("button")!.onclick = () => open(user);
    }
  }
  function login() {
    active = undefined;
    logout.hidden = true;
    app.innerHTML = `<section class="login"><small>GIA PHẢ • ĐẠI DIỆN CÁC NHÀ</small>
 <h1>Đăng nhập</h1><p>Dùng tài khoản Harry đã cấp cho nhà mình.</p>
 <form><label>Tên đăng nhập<input name="user" autocapitalize="none" autocomplete="username" required></label>
 <label>Mật khẩu<input type="password" name="password" autocomplete="current-password" required></label>
 <p role="alert"></p><button class="primary">Đăng nhập</button></form></section>`;
    const form = app.querySelector("form")!;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const values = new FormData(form);
      const msg = form.querySelector("p")!;
      let email: string;
      try {
        email = loginEmail(String(values.get("user")));
      } catch (e) {
        msg.textContent = (e as Error).message;
        return;
      }
      form.querySelector("button")!.disabled = true;
      msg.textContent = "Đang đăng nhập…";
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email,
          password: String(values.get("password")),
        });
        if (error || !data.user) throw error;
        await open(data.user.id);
      } catch {
        msg.textContent = "Không đăng nhập được. Kiểm tra tên, mật khẩu và kết nối.";
        form.querySelector("button")!.disabled = false;
      }
    };
  }
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      login();
    } catch {
      alert("Không đăng xuất được. Hãy kiểm tra mạng và thử lại.");
    } finally {
      logout.disabled = false;
    }
  };
  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") login();
    if (event === "SIGNED_IN" && active && session?.user.id !== active) location.reload();
  });
  client.auth
    .getSession()
    .then(({ data }) => (data.session ? open(data.session.user.id) : login()))
    .catch(login);
}
