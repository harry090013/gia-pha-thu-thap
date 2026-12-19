import "./style.css";

const env = import.meta.env;
const url = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  env.VITE_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const app = document.querySelector<HTMLElement>("#app")!;
const isPublic = () => location.hash === "#ky-uc-xua";
const publicPage = isPublic();

// Tách hẳn vòng đời phiên đăng nhập và trình xem khỏi trang công khai.
window.addEventListener("hashchange", (event) => {
  if (publicPage !== isPublic()) {
    event.stopImmediatePropagation();
    location.reload();
  }
});

if (publicPage) {
  void import("./public-memories.ts").then(({ showPublic }) => {
    if (isPublic()) return showPublic(app, url, key);
  });
} else if (!url || !key) {
  app.textContent =
    "Chưa cấu hình kết nối. Vui lòng báo Quang Hiếu kiểm tra hai biến VITE_SUPABASE.";
} else {
  void import("./main.ts").then(({ start }) => {
    if (!isPublic()) start(url, key);
  });
}
