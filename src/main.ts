import { connect, sendBadge, sendBell } from "./shell.ts";
import {
  markerKey,
  loginHint,
  type TagPerson,
  photoPath,
  preparing,
  newCount,
  noticeTarget,
  type Memory,
  type Notice,
} from "./memories.ts";
import { showMemories, showMemory, showNotices, toast, writeMemory } from "./ui.ts";
import type { Sent } from "./events.ts";
import { createClient } from "@supabase/supabase-js";
import { fields, loginEmail, overlay, type Person } from "./model.ts";
import {
  groupProposals,
  unseenCount,
  type Edit,
  type ProposedEvent,
  type Reason,
  type Reminder,
} from "./status.ts";
import {
  showProposals,
  button,
  showFamily,
  type Family,
  type ParentLink,
  type Marriage,
} from "./ui.ts";
import { unlock, presentation, keyStore } from "./viewer.ts";
import { openFiles, serve } from "./attachments.ts";

const app = document.querySelector<HTMLElement>("#app")!;
const logout = document.querySelector<HTMLButtonElement>("#logout")!;

export function start(url: string, key: string) {
  const client = createClient(url, key, { auth: { detectSessionInUrl: false } });
  const bucket = client.storage.from("anh-gia-pha");
  let active: string | undefined;

  function rememberLogin(signedIn: boolean) {
    try {
      if (signedIn) localStorage.setItem(loginHint, "1");
      else localStorage.removeItem(loginHint);
    } catch {
      // Trình duyệt có thể chặn lưu trữ.
    }
  }

  async function readTagPeople() {
    const people: TagPerson[] = [];
    for (;;) {
      const { data, error, status } = await client
        .rpc("ten_nguoi")
        .order("id")
        .range(people.length, people.length + 499);
      if (error?.code === "PGRST202" || status === 404)
        return read<TagPerson>("nguoi", "id,ho_ten,doi");
      if (error) throw error;
      people.push(...data);
      if (data.length < 500) return people;
    }
  }

  async function read<T>(table: string, columns: string, pending = false, owner?: string) {
    const result: T[] = [];
    // Phân trang theo thứ tự ổn định kể cả khi nhiều mục lưu cùng lúc.
    for (;;) {
      let query = client.from(table).select(columns);
      if (pending) query = query.eq("da_nhap", false).order("luc_sua");
      if (owner) query = query.eq("nguoi_sua", owner);
      query = table === "ly_do_tu_choi" ? query.order("bang").order("dong_id") : query.order("id");
      const { data, error } = await query.range(result.length, result.length + 499);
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
        pending,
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
  const profileTab = tabs.querySelector<HTMLButtonElement>("[data-panel=profile]")!;
  const badge = document.createElement("span");
  badge.className = "proposal-count";
  badge.hidden = true;
  profileTab.append(badge);
  const proposals = document.createElement("section");
  proposals.className = "proposals";
  profile.append(proposals);
  let revision = 0;
  let lastCount: number | undefined;
  let connectedFrame: HTMLIFrameElement | undefined;
  async function reminder(rpc: "lan_nhac_cua_toi" | "nhac_duyet"): Promise<Reminder> {
    const { data, error } = await client.rpc(rpc);
    if (error) throw error;
    return data;
  }

  async function loadProposals(user: string) {
    const request = ++revision;
    const current = () => request === revision && active === user;
    proposals.replaceChildren("Đang tải đề xuất…");
    function failed(error: unknown) {
      if (!current()) return;
      const code = (error as { code?: string })?.code;
      if (code && ["42703", "42P01", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(code)) {
        proposals.replaceChildren("Mục theo dõi đề xuất sẽ có sau khi cập nhật hệ thống.");
        return;
      }
      proposals.replaceChildren(
        "Chưa tải được trạng thái đề xuất. ",
        button("Thử lại", () => loadProposals(user)),
      );
    }
    try {
      const [rows, events, reasons, people, edition, info] = await Promise.all([
        read<Edit>(
          "thay_doi",
          "id,nguoi_id,muc,luc_sua,nguoi_sua,trang_thai,luc_duyet,da_nhap",
          false,
          user,
        ),
        read<ProposedEvent>(
          "su_kien_de_xuat",
          "id,ten,luc_tao,nguoi_sua,trang_thai,luc_duyet,da_nhap",
          false,
          user,
        ),
        read<Reason>("ly_do_tu_choi", "bang,dong_id,ly_do"),
        read<Pick<Person, "id" | "ho_ten">>("nguoi", "id,ho_ten"),
        client
          .from("ban_pha")
          .select("luc_tao")
          .order("luc_tao", { ascending: false })
          .limit(1)
          .maybeSingle(),
        reminder("lan_nhac_cua_toi"),
      ]);
      if (!current()) return;
      if (edition.error) throw edition.error;
      const groups = groupProposals(
        rows,
        events,
        reasons,
        new Map(people.map((p) => [p.id, p])),
        user,
        edition.data?.luc_tao ?? null,
      );
      showProposals(proposals, groups, info, () => reminder("nhac_duyet"), failed);
      const storageKey = "pha:proposals:" + user;
      let seen: string | null = null;
      try {
        seen = localStorage.getItem(storageKey);
        if (!profile.hidden) {
          // Chỉ đánh dấu đến kết quả mới nhất thực sự đã tải.
          for (const group of Object.values(groups).flat()) {
            if (group.luc_duyet && Date.parse(group.luc_duyet) > (Date.parse(seen ?? "") || 0))
              seen = group.luc_duyet;
          }
          if (seen) localStorage.setItem(storageKey, seen);
        }
      } catch {
        // Trình duyệt có thể chặn lưu trữ trên máy dùng chung.
      }
      const count = profile.hidden ? unseenCount(groups, seen) : 0;
      lastCount = count;
      if (connectedFrame) sendBadge(connectedFrame, count);
      badge.hidden = !profile.hidden || !count;
      badge.textContent = String(count);
      badge.setAttribute("aria-label", count + " kết quả chưa xem");
    } catch (error) {
      failed(error);
    }
  }
  const supplement = document.querySelector<HTMLButtonElement>("#supplement")!;
  const back = document.querySelector<HTMLButtonElement>("#back")!;
  const community = document.createElement("section");
  community.id = "community";
  community.hidden = true;
  profile.after(community);
  const memoryTab = button("Ký ức", () => (location.hash = "ky-uc"));
  const bellTab = button("🔔", () => (location.hash = "thong-bao"));
  bellTab.title = "Thông báo";
  profileTab.before(memoryTab, bellTab);
  back.onclick = () => select(viewer);
  let stopCommunity: (() => void) | undefined;
  let currentPanel = viewer;
  let blobUrl: string | undefined;

  let disconnect: (() => void) | undefined;
  function clearView() {
    stopCommunity?.();
    community.replaceChildren();
    revision++;
    lastCount = undefined;
    connectedFrame = undefined;
    proposals.replaceChildren();
    badge.hidden = true;
    disconnect?.();
    disconnect = undefined;
    viewer.classList.remove("connected");
    viewer.replaceChildren();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = undefined;
    app.replaceChildren();
    profile.querySelector("p")!.textContent = "";
  }
  function select(panel: HTMLElement, preserveHash = false) {
    currentPanel = panel;
    if (panel !== community && !preserveHash) {
      community.replaceChildren();
      if (
        location.hash.startsWith("#ky-uc/") ||
        ["#ky-uc", "#thong-bao", "#profile"].includes(location.hash)
      )
        history.replaceState(null, "", location.pathname + location.search);
    }
    const embedded = viewer.classList.contains("connected");
    tabs.hidden = !active || embedded;
    back.hidden = !embedded || panel === viewer;
    for (const element of [viewer, app, profile, community]) element.hidden = element !== panel;
    for (const button of tabs.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String(button.dataset.panel === panel.id));
    window.scrollTo(0, 0);
  }

  function startCommunity(user: string) {
    const storage = client.storage.from("ky-uc");
    const controller = new AbortController();
    const { signal } = controller;
    let count = 0;
    let generation = 0;
    let seen: string | null = null;
    function marker() {
      try {
        seen = localStorage.getItem(markerKey) ?? seen;
      } catch {
        /* Chỉ nhớ trong phiên. */
      }
      return seen;
    }
    function publish(n: number) {
      if (signal.aborted) return;
      count = n;
      bellTab.textContent = "🔔" + (n ? " " + n : "");
      bellTab.setAttribute("aria-label", "Thông báo mới " + n);
      if (connectedFrame) sendBell(connectedFrame, n);
    }
    async function refresh() {
      if (document.hidden || signal.aborted) return;
      const token = ++generation;
      const since = marker();
      let query = client.from("thong_bao").select("luc", { count: "exact" });
      if (since && Number.isFinite(Date.parse(since))) query = query.gt("luc", since);
      const result = await query.limit(50);
      if (!result.error && generation === token)
        publish(result.count ?? newCount(result.data, since));
    }
    async function notifications(root: HTMLElement) {
      const now = new Date().toISOString();
      const { data, error } = await client
        .from("thong_bao")
        .select("tieu_de,lien_ket,luc")
        .order("luc", { ascending: false })
        .order("id", { ascending: false })
        .limit(50);
      if (error) throw error;
      if (!root.isConnected || signal.aborted) return;
      showNotices(root, data as Notice[]);
      generation++;
      seen = data[0]?.luc ?? now;
      try {
        localStorage.setItem(markerKey, seen!);
      } catch {
        /* Chỉ nhớ trong phiên. */
      }
      publish(0);
    }
    async function clean(paths: string[]) {
      const owned = paths.filter(
        (path) =>
          path.startsWith(user + "/") && /^[\w-]+\.(jpg|webp)$/.test(path.slice(user.length + 1)),
      );
      if (!owned.length) return true;
      try {
        return !(await storage.remove(owned)).error;
      } catch {
        return false;
      }
    }
    async function memories(root: HTMLElement, hash: string) {
      const writing = hash === "#ky-uc/viet";
      const listing = hash === "#ky-uc";
      const columns =
        "id,tac_gia,tieu_de,nam,thang,ngay,khoang,anh,nguoi_ids,nguoi_dang,trang_thai,luc_sua";
      let rows: Memory[] = [];
      if (listing) rows = await read<Memory>("ky_uc", columns);
      else if (writing) {
        const { error } = await client.from("ky_uc").select("id", { head: true }).limit(1);
        if (error) throw error;
      } else {
        const query = client.from("ky_uc").select(columns + ",noi_dung");
        const result = await query.eq("id", hash.slice("#ky-uc/".length)).limit(1);
        if (result.error) throw result.error;
        rows = result.data as unknown as Memory[];
        if (!rows.length) {
          root.replaceChildren(
            "Không tìm thấy bài. ",
            button("Ký ức", () => (location.hash = "ky-uc")),
          );
          return;
        }
      }
      if (!root.isConnected) return;
      const people = await readTagPeople();
      const names = new Map(people.map((p) => [p.id, p.ho_ten]));
      const reasons = new Map<string, string>();
      if (rows.some((r) => r.trang_thai === "tu_choi" && r.nguoi_dang === user)) {
        for (const r of await read<{ bang: string; dong_id: string; ly_do: string }>(
          "ly_do_tu_choi",
          "bang,dong_id,ly_do",
        ))
          if (r.bang === "ky_uc") reasons.set(r.dong_id, r.ly_do);
      }
      const urls = new Map<string, string>();
      const paths = rows.flatMap((r) => (listing ? r.anh.slice(0, 1) : r.anh).map((p) => p.path));
      for (let i = 0; i < paths.length; i += 100) {
        if (!root.isConnected) return;
        const { data } = await storage.createSignedUrls(paths.slice(i, i + 100), 3600);
        for (const entry of data ?? [])
          if (entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
      }
      function finish(message: string, ok: boolean) {
        if (!root.isConnected || signal.aborted) return;
        toast(message + (ok ? "" : " Một số ảnh cũ chưa xoá được."));
        if (root.isConnected) location.hash = "ky-uc";
      }
      const view: Parameters<typeof showMemories>[2] = {
        user,
        people,
        names,
        reasons,
        urls,
        async remove(row) {
          const { error } = await client
            .from("ky_uc")
            .delete()
            .eq("id", row.id)
            .eq("nguoi_dang", user)
            .eq("trang_thai", "cho")
            .eq("luc_sua", row.luc_sua)
            .select("id")
            .single();
          if (error) throw error;
          finish("Đã xoá bài.", await clean(row.anh.map((p) => p.path)));
        },
        async save(draft, images, row) {
          const uploaded: string[] = [];
          let submitted = false;
          try {
            for (const photo of draft.anh) {
              const blob = images.get(photo.path);
              if (!blob) continue;
              if (signal.aborted) throw Error();
              const path = photoPath(user);
              const { error } = await storage.upload(path, blob, { contentType: "image/jpeg" });
              if (error) throw error;
              photo.path = path;
              uploaded.push(path);
            }
            if (signal.aborted) throw Error();
            const query = row
              ? client
                  .from("ky_uc")
                  .update(draft)
                  .eq("id", row.id)
                  .eq("nguoi_dang", user)
                  .eq("trang_thai", "cho")
                  .eq("luc_sua", row.luc_sua)
              : client.from("ky_uc").insert(draft);
            submitted = true;
            const result = await query.select("id").single();
            if (result.error) {
              // Mất kết nối có thể xảy ra sau khi máy chủ đã ghi bài.
              if (result.status >= 400 && result.status < 500) await clean(uploaded);
              throw result.error;
            }
          } catch (error) {
            if (!submitted) await clean(uploaded);
            throw error;
          }
          const removed = row?.anh.filter((p) => !draft.anh.some((a) => a.path === p.path)) ?? [];
          finish("Đã gửi, chờ anh Hiếu duyệt", await clean(removed.map((p) => p.path)));
        },
      };
      if (!root.isConnected) return;
      if (writing) writeMemory(root, view);
      else if (listing) showMemories(root, rows, view);
      else showMemory(root, rows[0], view);
    }
    async function route() {
      const hash = location.hash;
      if (hash === "#profile") {
        profileTab.click();
        return;
      }
      if (
        hash !== "#ky-uc" &&
        hash !== "#ky-uc/viet" &&
        hash !== "#thong-bao" &&
        !noticeTarget(hash)
      ) {
        if (currentPanel === community) select(viewer);
        return;
      }
      const root = document.createElement("div");
      root.textContent = "Đang tải…";
      community.replaceChildren(root);
      memoryTab.dataset.panel = hash.startsWith("#ky-uc") ? community.id : "";
      bellTab.dataset.panel = hash === "#thong-bao" ? community.id : "";
      select(community);
      try {
        if (hash === "#thong-bao") await notifications(root);
        else await memories(root, hash);
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code && ["42P01", "PGRST205", "42703", "PGRST204"].includes(code))
          root.textContent = preparing;
        else root.replaceChildren("Không tải được dữ liệu. ", button("Thử lại", route));
      }
    }
    window.addEventListener("hashchange", route, { signal });
    document.addEventListener("visibilitychange", refresh, { signal });
    const timer = setInterval(refresh, 300000);
    stopCommunity = () => {
      controller.abort();
      clearInterval(timer);
    };
    publish(0);
    void route();
    if (location.hash !== "#thong-bao") void refresh();
    return () => count;
  }
  async function open(user: string, email: string, password?: string) {
    function openProposals() {
      select(profile);
      void loadProposals(user);
    }
    active = user;
    rememberLogin(true);
    clearView();
    header.hidden = true;
    tabs.hidden = false;
    supplement.hidden = true;
    supplement.onclick = null;
    const name = email.split("@")[0];
    profile.querySelector("p")!.textContent = name;
    tabs.querySelector<HTMLButtonElement>("[data-panel=viewer]")!.onclick = () => select(viewer);
    profileTab.onclick = () => select(profile);
    select(viewer, true);
    const bells = startCommunity(user);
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
        name + (data?.nha_id ? " · Nhà " + data.nha_id : "");
      if (data?.nha_id) {
        supplement.hidden = false;
        profileTab.onclick = openProposals;
        void loadProposals(user);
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
            if (!data?.nha_id) return;
            select(app);
            if (id || !app.hasChildNodes()) void openFamily(user, data, app, id);
          },
          openProposals,
          () => logout.click(),
          () => {
            viewer.classList.add("connected");
            connectedFrame = frame;
            if (lastCount !== undefined) sendBadge(frame, lastCount);
            sendBell(frame, bells());
            select(currentPanel);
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
    rememberLogin(false);
    clearView();
    header.hidden = false;
    tabs.hidden = true;
    select(app, true);
    app.innerHTML = `<section class="login"><small>GIA PHẢ GIA ĐÌNH</small>
 <h1>Đăng nhập</h1><p>Dùng tài khoản Quang Hiếu đã cấp.</p>
 <form><label>Tên đăng nhập<input name="user" autocapitalize="none" autocomplete="username" required></label>
 <label>Mật khẩu<input type="password" name="password" autocomplete="off" required></label>
 <p role="alert"></p><button class="primary">Đăng nhập</button></form>
 <small><a href="#ky-uc-xua">Ký ức xưa</a></small></section>`;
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
