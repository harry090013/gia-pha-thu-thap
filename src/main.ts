import { connect } from "./shell.ts";
import type { Sent } from "./events.ts";
import { createClient } from "@supabase/supabase-js";
import { fields, loginEmail, overlay, type Person } from "./model.ts";
import { showFamily, type Family, type ParentLink, type Marriage } from "./ui.ts";
import { unlock, presentation, keyStore } from "./viewer.ts";
import { openFiles, serve } from "./attachments.ts";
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
  app.textContent = "Chưa cấu hình kết nối. Vui lòng báo Quang Hiếu kiểm tra hai biến VITE_SUPABASE.";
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
  async function openFamily(user: string, data: { nha_id: string }, app: HTMLElement, person = "") {
    app.textContent = "Đang tải dữ liệu nhà…";
    try {
      const [people, parents, marriages, pending, houses] = await Promise.all([
        read<Person>("nguoi", ["id", "nha_id", "doi", ...fields].join(",")),
        read<ParentLink>("quan_he", "parent_id,child_id,thu_tu,loai"),
        read<Marriage>("hon_phoi", "a,b,thu_tu"),
        read<Parameters<typeof overlay>[1][number]>("thay_doi", "nguoi_id,muc,gia_tri_moi", true),
        read<Family["houses"][number]>("nha", "id,thu_tu"),
      ]);
      if (user !== active) return;
      const family: Family = {
        home: data.nha_id,
        houses,
        user,
        events: () => read<Sent>("su_kien_de_xuat", "*"),
        async propose(row) {
          const { error } = await client.from("su_kien_de_xuat").insert(row);
          if (error) throw error;
        },
        async withdraw(id) {
          const { error } = await client
            .from("su_kien_de_xuat")
            .delete()
            .eq("id", id)
            .eq("da_nhap", false)
            .eq("nguoi_sua", user)
            .select("id")
            .single();
          if (error) throw error;
        },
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
      showFamily(app, family, person);
    } catch {
      if (active !== user) return;
      app.innerHTML = "<p>Không tải được gia phả. Kiểm tra kết nối.</p><button>Thử lại</button>";
      app.querySelector("button")!.onclick = () => openFamily(user, data, app, person);
    }
  }

  const tabs = document.querySelector<HTMLElement>("#tabs")!;
  const header = document.querySelector("header")!;
  const viewer = document.querySelector<HTMLElement>("#viewer")!;
  const profile = document.querySelector<HTMLElement>("#profile")!;
  const supplement = document.querySelector<HTMLButtonElement>("#supplement")!;
  const back = document.querySelector<HTMLButtonElement>("#back")!;
  back.onclick = () => select(viewer);
  let blobUrl: string | undefined;

  let disconnect: (() => void) | undefined;
  function clearView() {
    disconnect?.();
    disconnect = undefined;
    viewer.classList.remove("connected");
    viewer.replaceChildren();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = undefined;
    app.replaceChildren();
    profile.querySelector("p")!.textContent = "";
  }
  function select(panel: HTMLElement) {
    const embedded = viewer.classList.contains("connected");
    tabs.hidden = !active || embedded;
    back.hidden = !embedded || panel !== app;
    for (const element of [viewer, app, profile]) element.hidden = element !== panel;
    for (const button of tabs.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String(button.dataset.panel === panel.id));
    window.scrollTo(0, 0);
  }
  async function open(user: string, email: string, password?: string) {
    active = user;
    clearView();
    header.hidden = true;
    tabs.hidden = false;
    supplement.hidden = true;
    supplement.onclick = null;
    const name = email.split("@")[0];
    profile.querySelector("p")!.textContent = name;
    tabs.querySelector<HTMLButtonElement>("[data-panel=viewer]")!.onclick = () => select(viewer);
    tabs.querySelector<HTMLButtonElement>("[data-panel=profile]")!.onclick = () => select(profile);
    select(viewer);
    viewer.innerHTML =
      '<div class="loading" role="status"><p>Đang tải gia phả…</p><i></i><i></i><i></i></div>';
    const progress = viewer.querySelector("p")!;
    try {
      const [home, lock] = await Promise.all([
        client.from("dai_dien").select("nha_id").eq("user_id", user).maybeSingle(),
        client.from("o_khoa").select("salt,iv,khoa_boc,vong").eq("user_id", user).maybeSingle(),
      ]);
      if (user !== active) return;
      if (home.error || lock.error) throw Error();
      const data = home.data;
      profile.querySelector("p")!.textContent =
        name + (data ? " · Nhà " + data.nha_id : " · Chỉ xem");
      if (data) {
        supplement.hidden = false;
        supplement.onclick = () => {
          select(app);
          if (!app.hasChildNodes()) void openFamily(user, data, app);
        };
      }
      if (!lock.data) {
        viewer.textContent = "Chưa được cấp quyền xem gia phả. Vui lòng liên hệ Quang Hiếu.";
        await keyStore(user, null).catch(() => undefined);
        return;
      }
      const version = await client
        .from("ban_pha")
        .select("duong_dan,kich_thuoc,kem")
        .order("luc_tao", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (user !== active) return;
      if (version.error) throw version.error;
      if (!version.data) {
        viewer.textContent = "Chưa có bản phả. Vui lòng quay lại sau.";
        return;
      }
      const edition = version.data;
      const load = await openFiles(edition, async (path) => {
        const {
          data: { session },
        } = await client.auth.getSession();
        if (!session || session.user.id !== user || user !== active) throw Error();
        return fetch(new URL("/storage/v1/object/authenticated/pha-ma-hoa/" + path, url), {
          headers: { apikey: key, Authorization: "Bearer " + session.access_token },
          redirect: "error",
          cache: "no-store",
        });
      });
      const marker = lock.data.khoa_boc;
      const saved = password ? undefined : await keyStore(user).catch(() => undefined);
      if (user !== active) return;
      try {
        const key = password
          ? await unlock(lock.data, password)
          : saved?.marker === marker
            ? saved?.key
            : undefined;
        if (!key) throw Error();
        const html = await load(
          edition,
          (b) => presentation(b, key),
          (n) => {
            if (user === active)
              progress.textContent =
                n === 100 ? "Đang mở gia phả…" : "Đang tải gia phả… " + n + "%";
          },
        );
        if (user !== active) return;
        if (password) await keyStore(user, { marker, key }).catch(() => undefined);
        if (user !== active) return;
        const frame = document.createElement("iframe");
        frame.allow = "fullscreen";
        frame.allowFullscreen = true;
        frame.title = "Gia phả";
        frame.setAttribute("sandbox", "allow-scripts");
        blobUrl = URL.createObjectURL(html);
        frame.src = blobUrl;
        const stopFiles = serve(frame, edition.kem, key, load);
        const stopUI = connect(
          frame,
          viewer,
          user,
          name,
          data?.nha_id ?? "",
          (id) => {
            if (!data) return;
            select(app);
            if (id || !app.hasChildNodes()) void openFamily(user, data, app, id);
          },
          () => logout.click(),
          () => {
            viewer.classList.add("connected");
            select(viewer);
          },
        );
        disconnect = () => {
          stopUI();
          stopFiles();
        };

        viewer.replaceChildren(frame);
      } catch (error) {
        if (
          error instanceof TypeError ||
          (error instanceof Error && error.message === "Không tải được tệp.")
        )
          throw error;
        if (user === active)
          viewer.textContent =
            "Không mở được bản phả. Vào Tôi, đăng xuất rồi đăng nhập lại bằng mật khẩu hiện tại.";
      }
    } catch {
      if (user === active)
        viewer.textContent = "Không tải được gia phả. Kiểm tra kết nối mạng rồi tải lại trang.";
    }
  }
  function login() {
    if (active) void keyStore(active, null).catch(() => undefined);
    active = undefined;
    clearView();
    header.hidden = false;
    tabs.hidden = true;
    select(app);
    app.innerHTML = `<section class="login"><small>GIA PHẢ GIA ĐÌNH</small>
 <h1>Đăng nhập</h1><p>Dùng tài khoản Quang Hiếu đã cấp.</p>
 <form><label>Tên đăng nhập<input name="user" autocapitalize="none" autocomplete="username" required></label>
 <label>Mật khẩu<input type="password" name="password" autocomplete="off" required></label>
 <p role="alert"></p><button class="primary">Đăng nhập</button></form></section>`;
    const form = app.querySelector("form")!;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const values = new FormData(form);
      form.querySelector<HTMLInputElement>("[name=password]")!.value = "";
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
        if (error?.code === "invalid_credentials") {
          msg.textContent = "Tên đăng nhập hoặc mật khẩu không đúng.";
          form.querySelector("button")!.disabled = false;
          return;
        }
        if (error || !data.user) throw error;
        await open(data.user.id, email, String(values.get("password")));
      } catch {
        msg.textContent = "Không đăng nhập được. Kiểm tra kết nối mạng và thử lại.";
        form.querySelector("button")!.disabled = false;
      }
    };
  }
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      const cleared =
        !active ||
        (await keyStore(active, null).then(
          () => true,
          () => false,
        ));
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      if (active) login();
      if (!cleared)
        alert(
          "Đã đăng xuất. Trình duyệt không cho kiểm tra việc xoá khoá. Hãy xoá dữ liệu trang nếu dùng máy chung.",
        );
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
    .then(({ data }) =>
      data.session ? open(data.session.user.id, data.session.user.email ?? "") : login(),
    )
    .catch(login);
}
