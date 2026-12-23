# SmartPharma System

[**Mở demo công khai / Open live demo**](https://smartpharma-system-demo.vercel.app) · Không cần tài khoản · Dữ liệu giả lập / Synthetic data

![SmartPharma browser demo showing the FEFO risk filter, SKU search, and estimated outbound report](https://raw.githubusercontent.com/hzjanuary/oss-demo-media/593e7e025c1d79f7da7bd0e322383cdb3ccc3928/smartpharma/usage.gif)

*Captured in the live read-only demo with synthetic data: filter FEFO risk, search SKUs, and view the estimated outbound report. No stock changes or accounts.*

Hệ thống quản lý kho dược phẩm nội bộ phục vụ chạy thử cục bộ, gồm **4 service lõi** và **1 service Telegram tùy chọn** chạy bằng Docker Compose:
- **Frontend** React/Vite (`frontend/spsver1`)
- **Backend** Node.js/Express với xác thực session cookie (`backend`)
- **AI / FEFO Service** FastAPI tính toán ưu tiên FEFO xác định (`ai-service`)
- **MySQL 8.4** chỉ chạy nội bộ trên Docker network (`mysql`)
- **SPS Agent** Telegram bot tùy chọn dưới Compose profile `telegram` (`sps-agent`)

> **Lưu ý phạm vi & giới hạn (quan trọng):**
> - **Không chứa dữ liệu thực tế:** Repository này không chứa dữ liệu kho thật, dữ liệu khách hàng/bệnh nhân, thông tin liên hệ hay tài khoản thật. Thư mục `docker/mysql/init/` chỉ chứa lược đồ DDL (`01_schema.sql`) và dữ liệu mô phỏng phục vụ chạy thử (`02_demo.sql`), **không nhúng sẵn tài khoản hay mật khẩu mặc định**.
> - **Giới hạn mô hình dữ liệu:** Mỗi mã SKU (`product`) hiện lưu **một ngày hết hạn duy nhất trên mỗi SKU**, **không phải** hệ thống truy xuất đa lô (multi-lot traceability) hay sổ cái kho chuẩn ERP. Gợi ý FEFO là công cụ hỗ trợ tham khảo xác định (không tự động trừ kho), và báo cáo xuất kho là số liệu ước tính từ lịch sử nhập và tồn hiện tại (không phải đơn hàng POS hay doanh thu).
> - **Không dùng cho triển khai công khai / production và không tuyên bố tuân thủ tiêu chuẩn:** Cấu hình mặc định chỉ lắng nghe trên loopback (`127.0.0.1`) cho mục đích thử nghiệm cục bộ. Dự án này **không** phù hợp để triển khai trực tiếp ra môi trường công khai/production và **không** đưa ra bất kỳ cam kết hay tuyên bố tuân thủ tiêu chuẩn y tế, dược phẩm hoặc bảo mật nào (như GDP/GPP, HIPAA, v.v.).

## 1. Kiến trúc và cổng kết nối cục bộ

4 service lõi mặc định:
- **Frontend:** `http://localhost:3000` (chỉ bind `127.0.0.1:3000`)
- **Backend API:** `http://localhost:5000` (chỉ bind `127.0.0.1:5000`)
- **FEFO FastAPI Service:** `http://localhost:8000` (chỉ bind `127.0.0.1:8000`)
- **MySQL 8.4:** chạy nội bộ trong mạng `sps-network` (mặc định **không** mở cổng ra máy host; giữ múi giờ `Asia/Ho_Chi_Minh` và volume `mysql_data`)

Service tùy chọn (không khởi động mặc định):
- **SPS Agent (`sps-agent`):** chạy nội bộ khi bật profile `telegram`.

Luồng chính:
- Đăng nhập, phân quyền và quản lý kho qua Backend (`:5000`) bằng session cookie lưu trong MySQL.
- Giao diện Staff lấy gợi ý FEFO xác định trực tiếp từ FastAPI (`:8000`) mà không cần gọi API AI bên ngoài.
- Backend, FEFO Service và SPS Agent (nếu bật) dùng chung cơ sở dữ liệu MySQL nội bộ qua `sps-network`.

## 2. Khởi tạo môi trường và chạy nhanh (Docker Compose)

Yêu cầu: Node.js 20+ và Docker có Compose v2.

```bash
git clone https://github.com/hzjanuary/smartpharma-system.git
cd smartpharma-system
```

Docker Compose đọc toàn bộ biến môi trường từ **một file `.env` duy nhất tại thư mục gốc** (không cần tạo thêm `ai-service/.env` hay các file `.env` con).

### Bước 1: Tạo file `.env` cục bộ với secret ngẫu nhiên

```bash
node scripts/init-local.mjs
```

Script tạo file `.env` gốc (đã được `.gitignore` bỏ qua) với các chuỗi hex ngẫu nhiên cho:
- `MYSQL_ROOT_PASSWORD` (bắt buộc)
- `MYSQL_PASSWORD` (bắt buộc)
- `SESSION_SECRET` (bắt buộc)

Các biến tích hợp ngoài (`TELEGRAM_BOT_TOKEN`, `ADMIN_CHAT_ID`, `GEMINI_API_KEY`) để **trống mặc định**.

Script đồng thời tạo một cặp quản trị cục bộ mới; xem các biến dưới đây trong `.env` hoặc đổi chúng trước khi tạo tài khoản. Không commit `.env` lên Git:
- `DEMO_ADMIN_USERNAME`
- `DEMO_ADMIN_PASSWORD`

> `DEMO_ADMIN_USERNAME` và `DEMO_ADMIN_PASSWORD` chỉ được Docker Compose truyền riêng cho service `backend`. `DATABASE_URL` cho `ai-service` và `sps-agent` được Compose tự dựng nội bộ từ `MYSQL_USER`, `MYSQL_PASSWORD` và `DB_NAME`.

### Bước 2: Khởi động 4 service lõi

```bash
docker compose up --build -d
```

Lần khởi tạo đầu tiên, MySQL 8.4 sẽ tự chạy các file trong `./docker/mysql/init/` (`01_schema.sql` rồi đến `02_demo.sql`).

### Bước 3: Khởi tạo tài khoản Manager demo cục bộ

```bash
docker compose exec backend node scripts/bootstrap-manager.cjs
```

Lệnh này tạo tài khoản `manager` từ `DEMO_ADMIN_USERNAME` / `DEMO_ADMIN_PASSWORD` trong `.env`. Sau khi đăng nhập tại `http://localhost:3000`, tài khoản `manager` có thể tạo thêm tài khoản `staff` trong không gian Admin.

### Các lệnh quản lý Docker thường dùng

```bash
# Kiểm tra trạng thái container
docker compose ps

# Dừng hệ thống (giữ dữ liệu volume)
docker compose down

# Reset toàn bộ DB để chạy lại docker/mysql/init/ (01_schema.sql và 02_demo.sql)
docker compose down -v
docker compose up --build -d
```

## 3. Tích hợp tùy chọn (mặc định tắt)

- **Thông báo đăng nhập Telegram ở Backend:** tắt hoàn toàn khi `TELEGRAM_BOT_TOKEN` hoặc `ADMIN_CHAT_ID` để trống (mặc định). Chỉ hoạt động khi bạn chủ động điền cả hai biến trong `.env` gốc.
- **Gemini AI (`GEMINI_API_KEY`):** để trống mặc định. Các endpoint FEFO xác định của `ai-service` chạy hoàn toàn nội bộ với MySQL và **không** thực hiện lời gọi mạng ra dịch vụ AI bên ngoài.
- **SPS Agent Telegram Bot (`profile: telegram`):** chỉ khởi động khi bạn đã cấu hình `TELEGRAM_BOT_TOKEN` (và `GEMINI_API_KEY` nếu dùng hội thoại LLM) trong `.env` gốc và chạy:

```bash
docker compose --profile telegram up --build -d
```

## 4. Xác thực & phân quyền (Backend)

- Xác thực bằng session cookie (`pharmacy_sid`, `httpOnly`, lưu trên MySQL qua `express-mysql-session`).
- Không hỗ trợ tự đăng ký công khai trên giao diện đăng nhập; không ghi log `req.session.user` ra console.
- Các vai trò backend gồm `manager` và `staff`:
  - `/api/product`, `/api/history_import`, `/api/dashboard`: yêu cầu đã đăng nhập với vai trò `manager` hoặc `staff`.
  - `/api/product_category`: `GET` cho phép cả `manager` và `staff` đã đăng nhập; `POST`, `PUT`, `DELETE` chỉ cho phép `manager`.
  - `/api/admin/*` và `POST /api/auth/register`: chỉ cho phép `manager` đã đăng nhập.

## 5. Chức năng chính

- Giao diện React/Vite (`frontend/spsver1`) tách luồng **Admin** (`manager`) và **Staff** (`staff`) với hệ thống lọc tìm kiếm, trạng thái loading/error/empty và hộp thoại xác nhận cho thao tác xuất kho thủ công, xóa, khôi phục.
- **Admin:** quản lý tài khoản/phân quyền, danh mục sản phẩm, thống kê tổng quan, sao lưu/khôi phục dữ liệu.
- **Staff:** dashboard tổng quan, cảnh báo tồn thấp/hết hàng, danh sách gợi ý FEFO xác định (tách biệt với thao tác trừ kho thủ công), quản lý sản phẩm (thêm/sửa/xóa), báo cáo xuất kho ước tính hỗ trợ xuất CSV, nhập sản phẩm hàng loạt từ Excel/CSV (`xlsx`/`xls`/`csv`), xuất kho hàng loạt từ Excel/CSV.
- **Kiểm định dữ liệu Backend (`backend/src/controller/productController.js`):** chặn tồn kho âm/thập phân, giá âm, mã/tên rỗng, ngày hết hạn không hợp lệ theo lịch (ví dụ `2026-02-30`), chuẩn hóa khoảng trắng, sắp xếp xác định (`created_at DESC, product_id DESC`), tạo sản phẩm và phiếu nhập đầu kỳ trong cùng giao dịch MySQL, chỉ xóa ảnh cũ sau khi cập nhật thành công.

### Định dạng file import sản phẩm (Staff)

Header chuẩn:

```csv
product_code,product_name,category_id,unit,purchase_price,selling_price,quantity,expiry_date,image,description
```

Lưu ý:
- Cột bắt buộc: `product_code`, `product_name`.
- Có thể dùng `category_id` hoặc `category_name` để ánh xạ danh mục.
- Hỗ trợ các tên cột tiếng Việt tương đương: `don_vi`, `gia_nhap`, `gia_ban`, `so_luong`, `han_dung`, `hinh_anh`, `mo_ta`.
- Hỗ trợ định dạng ngày `YYYY-MM-DD`, `M/D/YY`, `M/D/YYYY` (ngày sai lịch bị từ chối thay vì tự đổi ngày).

### Định dạng file xuất kho hàng loạt (Staff)

Header chuẩn:

```csv
product_code,so_luong_xuat
```

Lưu ý:
- Hỗ trợ tên cột `export_quantity` hoặc `so_luong_xuat` (số nguyên dương, không vượt quá tồn kho hiện tại).
- Mẫu độc lập: [nhập sản phẩm](dataset/staff_products_import_test.csv) và [xuất hàng loạt](dataset/staff_stockout_test.csv); toàn bộ là dữ liệu mô phỏng.

## 6. API FEFO (`ai-service`)

- `GET /health`
- `POST /api/v1/inventory-recommendation`
- `GET /api/v1/inventory-lots`
- `GET /api/v1/inventory-recommendation/from-db`

Phân tầng mức rủi ro FEFO (xác định theo số ngày còn lại đến `expiry_date`):
- `EXPIRED`: `< 0` (hiển thị trong cảnh báo nhưng không nằm trong danh sách ưu tiên xuất)
- `HIGH`: `0..30`
- `MEDIUM`: `31..90`
- `LOW`: `> 90`

## 7. Kiểm tra mã nguồn cục bộ

- **Backend:** trong thư mục `backend`, chạy `npm ci` và `npm test` (`node --test tests/productController.test.js`).
- **Frontend:** trong thư mục `frontend/spsver1`, chạy `npm ci`, `node --test tests/inventory.test.js`, `npm run lint` và `npm run build`.

### Kết quả xác minh

Đã chạy 13 bài kiểm thử backend, 3 bài frontend, ESLint và build Vite. Kiểm tra tích hợp dùng MySQL Community 8.4.13 và FastAPI chạy cục bộ, không dùng dịch vụ giả lập: đăng nhập thực cho manager/staff, kiểm tra quyền kho, tạo sản phẩm và phiếu nhập trong cùng giao dịch, chặn ngày sai, lọc lô hết hạn khỏi gợi ý FEFO, nhập CSV, xuất kho hàng loạt, xuất báo cáo CSV và hiển thị trên Edge desktop/mobile. Tất cả bản ghi trong kiểm tra là mô phỏng.

Đã kiểm tra cấu trúc Compose, MySQL không xuất cổng ra máy host và các cổng web bind loopback. Chưa chạy container Docker trong lần xác minh này; chưa kiểm thử Gemini/Telegram trực tiếp.

## 8. Lưu ý vận hành & sự cố thường gặp

- **Thiếu biến bắt buộc khi chạy Compose:** chạy `node scripts/init-local.mjs` trước để tạo `.env` gốc chứa `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `SESSION_SECRET`.
- **Docker volume:** `mysql_data` lưu cơ sở dữ liệu và `backend_uploads` lưu ảnh tải lên. Init SQL chỉ áp dụng khi volume MySQL mới. Đừng dùng `docker compose down -v` với dữ liệu cần giữ; lệnh đó xóa các volume của stack.
- **Không đăng nhập được sau lần chạy mới:** `02_demo.sql` không tạo sẵn user; cần thiết lập `DEMO_ADMIN_USERNAME` / `DEMO_ADMIN_PASSWORD` trong `.env` gốc và chạy `docker compose exec backend node scripts/bootstrap-manager.cjs`.
- **Mất session khi gọi API:** kiểm tra `FRONTEND_ORIGIN=http://localhost:3000` và truy cập đúng qua `http://localhost:3000` (backend `:5000`, FEFO `:8000`).
- **Gọi `POST /api/auth/register` hoặc `/api/admin` nhận 401/403:** cần đăng nhập bằng tài khoản có vai trò `manager`.

## Bản demo trên trình duyệt (chỉ đọc)

**[Mở bản demo SmartPharma](https://smartpharma-system-demo.vercel.app)** để xem dashboard nhân viên, tìm và lọc 12 SKU mẫu, xem cảnh báo hạn dùng, kiểm tra thứ tự ưu tiên FEFO và tải CSV xuất kho ước tính. Không cần tài khoản. Tất cả dữ liệu đều là giả lập, không có cơ sở dữ liệu thật, chatbot, gọi API hay thao tác ghi. Đây không phải hệ thống vận hành nhà thuốc thật hoặc công cụ tư vấn y tế.

Để chạy đúng bản cùng chế độ ở máy cục bộ, dùng Node.js 20.19+ thuộc nhánh 20 hoặc Node.js 22.12+/24:

```sh
cd frontend/spsver1
npm ci
npm run build:demo
npm run preview:demo -- --host 127.0.0.1
```

Bản demo chỉ dùng tệp tĩnh trong `frontend/spsver1/dist-demo/`; site công khai không tải backend hay cấu hình máy chủ. Lệnh `npm run build` thông thường vẫn tạo frontend đầy đủ tại `dist/` và cần backend đã cấu hình cùng phiên đăng nhập.
