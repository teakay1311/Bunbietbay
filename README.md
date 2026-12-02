<p align="center">
  <img src="public/app-logo.svg" alt="Logo Bunbietbay Trips" width="96" height="96">
</p>

# Bunbietbay Trips

Bunbietbay Trips giúp bạn lên lịch đi chơi, theo dõi ngân sách và chia tiền khi đi cùng bạn bè. Mỗi chuyến đi có một chỗ để lưu lịch trình, địa điểm, danh sách hành lý, ảnh và nhật ký.

## Giao diện ứng dụng

Ảnh chụp từ ứng dụng với dữ liệu mẫu của chuyến đi Đà Lạt.

### Lịch trình theo ngày

![Lịch trình Đà Lạt với các hoạt động theo ngày](docs/images/lich-trinh.png)

### Ngân sách và chi tiêu

![Màn hình chi tiêu với ngân sách, số tiền đã chi và số dư](docs/images/chi-tieu.png)

## Bạn có thể làm gì?

- **Lên lịch trình.** Sắp xếp từng ngày, ghi giờ bay, lưu thông tin đặt chỗ và đánh dấu hoạt động đã hoàn thành.
- **Theo dõi ngân sách và chia tiền.** Ghi ai đã trả và ai cùng chia khoản đó. Ứng dụng tính số tiền mỗi người cần trả hoặc nhận lại.
- **Chuẩn bị trước khi đi.** Lưu quán ăn, khách sạn và điểm tham quan vào sổ tay. Dùng danh sách hành lý để đánh dấu đồ đã chuẩn bị.
- **Lên kế hoạch cùng bạn bè.** Mời qua email, cấp quyền xem hoặc sửa, phân công việc và tạo bình chọn.
- **Lưu kỷ niệm.** Thêm ảnh và viết nhật ký theo chuyến đi hoặc theo từng hoạt động.

## Cài đặt và bắt đầu

1. Trên macOS, tải tệp `.dmg` từ [GitHub Releases](https://github.com/teakay1311/Bunbietbay/releases). Bạn cũng có thể chạy bản web hoặc tự đóng gói bản Windows từ mã nguồn theo hướng dẫn bên dưới.
2. Mở mục **Chuyến đi** và tạo chuyến mới với điểm đến, ngày đi và ngân sách dự kiến.
3. Thêm lịch trình, địa điểm và hành lý trước khi đi. Trong chuyến đi, ghi lại khoản chi, ảnh và nhật ký.

Bản chạy trên máy tính có chế độ lưu dữ liệu trên thiết bị. Khi đăng nhập, bạn có thể đồng bộ giữa các thiết bị và cộng tác theo quyền được cấp.

## Chạy từ mã nguồn

<details>
<summary>Cài đặt, kiểm thử và đóng gói</summary>

Cần Node.js 22 trở lên và npm.

```bash
npm ci
npm run dev
```

Mở `http://localhost:3000`. Dùng `npm run dev:desktop` để chạy giao diện cùng Electron.

| Lệnh | Mục đích |
| --- | --- |
| `npm test`, `npm run typecheck`, `npm run lint` | Chạy kiểm thử và kiểm tra mã TypeScript |
| `npm run test:smoke` | Kiểm tra các màn hình chính bằng Playwright với Chromium |
| `npm run test:electron-smoke` | Build và kiểm tra bản Electron với thư mục dữ liệu tạm |
| `npm run dist:mac`, `npm run dist:win` | Tạo bộ cài trên hệ điều hành tương ứng trong thư mục `release/` |

Có thể chạy workflow [Build desktop installers](.github/workflows/desktop-build.yml) trên GitHub Actions để tạo bộ cài macOS và Windows.

</details>

<details>
<summary>Cấu hình đăng nhập, đồng bộ và lưu ảnh</summary>

**Neon.** Đăng nhập dùng Neon Auth. Dữ liệu dùng Neon Data API với quyền truy cập theo từng chuyến đi. Với cơ sở dữ liệu mới, bật hai dịch vụ trên cùng cơ sở dữ liệu, rồi tạo schema ứng dụng bằng `node scripts/neon-schema.mjs` và chạy SQL sinh ra. Dùng riêng một dự án thử cho staging.

Đặt `VITE_NEON_AUTH_URL`, `VITE_NEON_DATA_API_URL` và `VITE_AUTH_SITE_URL` trong `.env.local` hoặc môi trường build. Biến cuối là địa chỉ web dùng trong liên kết đặt lại mật khẩu từ bản cài. Thêm địa chỉ web vào danh sách tên miền tin cậy của Neon Auth. Bật xác minh email và thu hồi phiên khi đặt lại mật khẩu.

Nếu tài khoản được chuyển từ hệ thống cũ, chọn **Quên mật khẩu** bằng email đã dùng trước đây để đặt mật khẩu mới một lần. Sau đó bạn có thể dùng mật khẩu mới trên web và bản cài.

**Cloudinary.** Để lưu ảnh trên Cloudinary, đặt `VITE_CLOUDINARY_CLOUD_NAME` và `VITE_CLOUDINARY_UPLOAD_PRESET`. Có thể đặt thêm `VITE_CLOUDINARY_FOLDER`. Khi bỏ qua cấu hình này, ứng dụng lưu ảnh đã nén trên thiết bị. Với cấu hình tải ảnh unsigned, thao tác xóa trong ứng dụng chỉ gỡ liên kết nếu chưa cấu hình dịch vụ xóa bằng `VITE_CLOUDINARY_DELETE_ENDPOINT`.

</details>

<details>
<summary>Triển khai bản web</summary>

- Cloudflare Workers Builds tự build và triển khai bản web production khi có commit mới trên nhánh `main`, kể cả khi gộp pull request. Xem kết quả trong mục **Builds** của Worker `bunbietbay`.
- Chạy `npm run deploy:staging` với biến môi trường Neon của staging.
- Chạy `npm run deploy` với biến môi trường Neon của production. Wrangler cần quyền triển khai Worker trong tài khoản Cloudflare.
- Với bộ cài chính thức trên GitHub Actions, đặt ba biến Neon và địa chỉ web trong GitHub Environment `production` trước khi chạy workflow tạo bộ cài.

</details>

## Giấy phép

Mã nguồn được phát hành theo [Apache License 2.0](LICENSE).
