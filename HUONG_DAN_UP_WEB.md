# Hướng dẫn đưa Thư Viện Học Liệu Số lên Web (Từ con số 0)

Toàn bộ mã nguồn đã được tối ưu gọn nhẹ (**~10,4 MB** gồm 32 ảnh `.webp` Full HD + 15 GV thực tế + 17 tài khoản + hệ thống nén ảnh tự động + tải file lên tới 50 MB).

> **Lưu ý:** Khung *"Điền nhanh tài khoản dùng thử"* và các chữ gợi ý ở ô Đăng nhập chỉ hiển thị ở máy cá nhân (`localhost` / `127.0.0.1`). Khi chạy trên tên miền web thật (`*.vercel.app`), hệ thống **tự động ẩn hoàn toàn**.

---

## Bước 1: Tạo tài khoản & Database trên Supabase (Miễn phí)

1. Mở trình duyệt vào **https://supabase.com** → bấm **Start your project** → đăng ký/đăng nhập bằng **tài khoản mới** (Gmail hoặc GitHub mới đều được).
2. Bấm **New Project**:
   - **Name**: gõ `thuvien-toan-tin`
   - **Database Password**: bấm **Generate a password** (lưu lại ở sổ tay cho chắc, thực tế web sẽ dùng API Key).
   - **Region**: chọn **Southeast Asia (Singapore)** (gần Việt Nam nhất, chạy rất nhanh).
   - Bấm **Create new project** và chờ khoảng 1–2 phút cho project khởi tạo xong.

---

## Bước 2: Khởi tạo toàn bộ bảng, tài khoản & dữ liệu (1 lần duy nhất)

1. Ở menu bên trái Supabase, bấm vào **SQL Editor** (biểu tượng trang giấy có dấu `>_`).
2. Bấm **+ New query**.
3. Trên máy tính, mở file `d:\ThuvienHLS\supabase\schema_and_seed.sql` (mở bằng Notepad), bấm **`Ctrl + A`** rồi **`Ctrl + C`** để copy toàn bộ nội dung.
4. Quay lại ô **SQL Editor** trên Supabase, bấm **`Ctrl + V`** để dán vào → bấm nút **Run** (màu xanh góc dưới phải).
5. Khi thấy thông báo **Success. No rows returned** (hoặc dấu tích xanh) là xong!
   *(Bước này đã tự tạo sẵn toàn bộ bảng dữ liệu, 3 kho lưu file `avatars`/`photos`/`docs`, 15 giáo viên thực tế, 17 tài khoản và 32 ảnh hoạt động.)*

---

## Bước 3: Lấy 2 mã khóa kết nối từ Supabase

1. Ở menu bên trái Supabase, bấm biểu tượng bánh răng **Project Settings** (dưới cùng) → chọn mục **API** (hoặc **API Keys**).
2. Copy tạm 2 dòng sau ra Notepad (chút nữa dán vào Vercel):
   - **Project URL** (dạng `https://abcdefghijk.supabase.co`)
   - **service_role** key (mục *Project API keys* hoặc *Legacy API Keys* → bấm nút **Reveal** rồi Copy; chuỗi dài bắt đầu bằng `eyJ...` hoặc `sb_secret_...`).
   > ⚠️ **Quan trọng:** Không gửi `service_role` key này lên nhóm chat công khai. Chỉ dán vào phần **Environment Variables** của Vercel ở Bước 5.

---

## Bước 4: Đưa mã nguồn lên GitHub (bằng tài khoản mới)

1. Đăng nhập tài khoản **GitHub mới** tại **https://github.com** (nếu chưa có thì bấm *Sign up* tạo miễn phí).
2. Bấm dấu **`+`** góc trên phải → **New repository**:
   - **Repository name**: gõ `thuvien-hoc-lieu-so`
   - Chọn **Private** (để riêng tư cho tổ) → bấm **Create repository**.
   - Giữ nguyên trang đó để copy đường dẫn dạng `https://github.com/<ten-tai-khoan-moi>/thuvien-hoc-lieu-so.git`.
3. Mở **PowerShell** (hoặc Command Prompt) ngay trong thư mục `d:\ThuvienHLS` và chạy lần lượt các lệnh sau:

```powershell
cd d:\ThuvienHLS
git init
git branch -M main
git config user.name "Ten Cua Ban"
git config user.email "email-tai-khoan-github-moi@gmail.com"
git add .
git commit -m "Khoi tao Thu vien Hoc lieu so To Toan - Tin"
git remote add origin https://github.com/<TEN-TAI-KHOAN-MOI>/thuvien-hoc-lieu-so.git
git push -u origin main
```

*(Thay `<TEN-TAI-KHOAN-MOI>` bằng tên tài khoản GitHub mới của bạn. Nếu Windows bật cửa sổ đăng nhập GitHub, hãy đăng nhập bằng **tài khoản GitHub mới** đó. Nếu trước đây máy từng lưu tài khoản GitHub cũ, vào **Control Panel → Credential Manager → Windows Credentials**, xóa mục `git:https://github.com` rồi chạy lại `git push -u origin main`.)*

---

## Bước 5: Đưa web lên Vercel & Dán 2 khóa Supabase

1. Vào **https://vercel.com** → bấm **Sign Up** → chọn **Continue with GitHub** (đăng nhập bằng **tài khoản GitHub mới** vừa tạo).
2. Ở màn hình chính Vercel, bấm **Add New... → Project**.
3. Tìm repo **`thuvien-hoc-lieu-so`** → bấm **Import**.
4. Ở màn hình cấu hình trước khi Deploy:
   - **Framework Preset**: để mặc định là **Other** (không cần sửa Build Command hay Output Directory).
   - Bấm mở mục **Environment Variables**, thêm đúng **2 dòng** đã copy ở Bước 3:
     1. Key: `SUPABASE_URL` → Value: *(dán Project URL của bạn)* → bấm **Add**
     2. Key: `SUPABASE_SERVICE_ROLE_KEY` → Value: *(dán khóa `service_role` của bạn)* → bấm **Add**
5. Bấm nút **Deploy** và chờ khoảng 20–40 giây!
6. Xong! Vercel sẽ cấp đường link web chính thức dạng **`https://thuvien-hoc-lieu-so.vercel.app`** — bạn bấm vào để mở web ngay!

---

## Bước 6: Kiểm tra sau khi lên web & Đổi mật khẩu Admin

1. Mở link web Vercel vừa tạo:
   - Kiểm tra **Trang chủ**, **Giới thiệu tổ** (đủ 15 GV), **Ảnh hoạt động** (đủ 32 ảnh `.webp` chạy mượt).
   - Bấm **Đăng nhập**: xác nhận không còn khung dùng thử và không còn chữ gợi ý.
2. Đăng nhập lần đầu bằng tài khoản quản trị: `admin` / `admin123`.
3. **Bấm vào avatar `QT` góc trên phải → Đổi mật khẩu** để đổi ngay mật khẩu `admin123` thành mật khẩu riêng an toàn của bạn!
4. Từ giờ trở đi:
   - Ảnh đại diện GV mới, ảnh hoạt động mới và tài liệu PDF/Word/PPTX (tới 50 MB) sẽ tự động lưu lên **Supabase Storage**.
   - Nếu sau này muốn sửa giao diện ở máy và cập nhật lên web, bạn chỉ cần chạy 3 lệnh ở `d:\ThuvienHLS`:
     ```powershell
     git add .
     git commit -m "Cap nhat giao dien"
     git push
     ```
     Vercel sẽ tự động cập nhật web trong ~20 giây!
