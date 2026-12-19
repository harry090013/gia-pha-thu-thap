export function request(
  event: Pick<MessageEvent, "source" | "origin" | "data">,
  frame: Window | null,
  representative: boolean,
) {
  const m = event.data;
  if (!frame || event.source !== frame || event.origin !== "null" || !m || m.type !== "pha:ui")
    return;
  const size = Object.keys(m).length;
  if (m.action === "ky-uc" || m.action === "thong-bao") {
    if (size === 2 || (size === 3 && m.id === "")) return { action: m.action as string, id: "" };
    return;
  }
  if (size !== 3 || typeof m.id !== "string") return;
  const { action, id } = m as { action: string; id: string };
  if (action === "map") {
    if (!/^https:\/\//i.test(id) || id.length > 4096) return;
    try {
      const url = new URL(id);
      if (url.username || url.password) return;
    } catch {
      return;
    }
  } else if (action === "proposals") {
    if (!representative || id !== "") return;
  } else if (action === "remember" || (representative && action === "add")) {
    if (id.length > 160 || /[\x00-\x1f]/.test(id)) return;
  } else if (!["enter", "exit", "ready", "logout", "print"].includes(action) || id !== "") return;
  return { action, id };
}

export function sendBell(frame: HTMLIFrameElement, count: number) {
  frame.contentWindow?.postMessage({ type: "pha:bell", count }, "*");
}

export function sendBadge(frame: HTMLIFrameElement, count: number) {
  frame.contentWindow?.postMessage({ type: "pha:badge", count }, "*");
}

export function connect(
  frame: HTMLIFrameElement,
  container: HTMLElement,
  user: string,
  name: string,
  home: string,
  add: (id: string) => void,
  proposals: () => void,
  logout: () => void,
  ready: () => void,
) {
  const key = "pha:me:" + user;
  const doc = document as Document & {
    webkitFullscreenElement?: Element;
    webkitExitFullscreen?: () => void;
  };
  const el = container as HTMLElement & { webkitRequestFullscreen?: () => void };
  const native = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
  const controller = new AbortController();
  const signal = controller.signal;
  function exit() {
    container.classList.remove("full");
    if (native()) void (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
    frame.contentWindow?.postMessage({ type: "pha:exited" }, "*");
  }
  for (const event of ["fullscreenchange", "webkitfullscreenchange"])
    document.addEventListener(
      event,
      () => {
        if (!native()) exit();
      },
      { signal },
    );
  const dialog = document.querySelector<HTMLDialogElement>("#map")!;
  window.addEventListener(
    "message",
    (event) => {
      const msg = request(event, frame.contentWindow, !!home);
      if (!msg) return;
      const { action, id } = msg;
      switch (action) {
        case "ready": {
          let me = "";
          try {
            me = localStorage.getItem(key) || "";
          } catch {
            /* Chỉ nhớ trong phiên. */
          }
          frame.contentWindow?.postMessage({ type: "pha:account", name, home, me }, "*");
          ready();
          break;
        }
        case "remember":
          try {
            localStorage.setItem(key, id);
          } catch {
            /* Chỉ nhớ trong phiên. */
          }
          break;
        case "enter":
          container.classList.add("full");
          try {
            void (el.requestFullscreen ?? el.webkitRequestFullscreen)?.call(el)?.catch(() => {});
          } catch {
            /* Dùng chiều cao màn hình. */
          }
          break;
        case "exit":
          exit();
          break;
        case "print":
          window.print();
          break;
        case "map": {
          const link = dialog.querySelector("a")!;
          link.href = id;
          link.textContent = "Chỉ đường trên " + link.hostname;
          link.onclick = () => dialog.close();
          dialog.showModal();
          break;
        }
        case "add":
          exit();
          add(id);
          break;
        case "proposals":
          exit();
          proposals();
          break;
        case "ky-uc":
        case "thong-bao":
          exit();
          location.hash = action;
          break;
        case "logout":
          exit();
          logout();
          break;
      }
    },
    { signal },
  );
  return () => {
    controller.abort();
    dialog.close();
    exit();
  };
}
