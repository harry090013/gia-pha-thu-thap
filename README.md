# Gia phả • Thu thập thông tin

SPA tiếng Việt cho đại diện các nhà. Dùng Node 24 và npm.

## Chuẩn bị Supabase

1. Trong SQL Editor của dự án mới, chạy một lần toàn bộ `supabase/d13-1.sql` từ repo chính. Tệp tạo bảng, RLS, trigger và bucket riêng `anh-gia-pha`.
2. Bật đăng nhập email/mật khẩu, tắt đăng ký tự do. Đẩy cây từ repo chính bằng `npm run day-len-online` sau khi kiểm tra bản thử. Lấy mã nhà từ `public.nha`.
3. Trong Authentication → Users, tạo người dùng bằng mật khẩu và email đã xác nhận dạng `nha-mau@gia-pha.local`. Tên nhập trên web là `nha-mau`. Dùng chữ không dấu, số và dấu `-`, `_`, `.` giữa các từ.
4. Sao chép UUID người dùng. Thay hai giá trị mẫu bên dưới rồi chạy trong SQL Editor. Mỗi nhà có một đại diện.

```sql
insert into public.dai_dien (user_id, nha_id)
values ('<UUID người dùng>', '<mã nhà>');
```

## Chạy và triển khai

Chép `.env.example` thành `.env.local`, điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (khóa anon công khai). Không dùng service key trên web. Không đưa tệp cấu hình cục bộ vào Git.

```sh
npm ci
npm test
npm run dev
npm run build
npm run preview
```

Trên Vercel, đặt cả hai biến trước khi build. Lệnh build là `npm run build`, thư mục xuất là `dist`. Build lại khi đổi biến. Thiếu cấu hình thì trang chỉ hiện thông báo.

## Quy ước D13-2

- Lưu từng mục đổi vào `thay_doi`. Khi tải, ghép các mục chưa nhập theo thời gian. Sau khi đồng bộ, cần cập nhật lại bản gốc online. Thêm người và quan hệ là hai lần ghi có trigger. Nếu gián đoạn, bấm **Thử lại** ngay tại phiếu để dùng lại cùng mã.
- Tính 10 mục cơ bản, thêm 5 mục khi đã mất. Ngày sinh chỉ có năm vẫn tính đủ. Ngày sinh âm lịch đã có được giữ nguyên. Ngày giỗ lưu âm lịch, chưa chuyển lịch.
- Dùng chung ô quê quán / nơi ở và ô nghề nghiệp / chức tước. Chỉ có năm mất và ngày giỗ âm lịch. SQL hiện chưa có quyền xem tiến độ mọi nhà.
