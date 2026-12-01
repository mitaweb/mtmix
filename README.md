# MTMix

Phần mềm sản xuất video trực tiếp (live switcher) cho Windows: trộn nhiều nguồn hình/tiếng, chuyển cảnh Preview → Program, overlay, ghi hình MP4 và stream RTMP.

## Tải về

Vào trang [Releases](https://github.com/mitaweb/mtmix/releases/latest) và tải:

- **`MTMix-<phiên bản>-win-x64.zip`**: giải nén ra một thư mục, chạy `MTMix.exe`. Không cần cài đặt; FFmpeg đã có sẵn bên trong.
- **`MTMix-Setup-<phiên bản>.exe`**: bản cài đặt (chọn thư mục cài, tạo shortcut).

Lần đầu chạy, Windows SmartScreen có thể cảnh báo vì file chưa ký số: bấm **More info → Run anyway**.

Yêu cầu: Windows 10/11 64-bit. Input PowerPoint cần cài Microsoft PowerPoint.

## Tính năng chính

- **Nguồn (input):** video, danh sách phát, hình ảnh, ảnh trình chiếu, GIF / chuỗi ảnh, PowerPoint (trình chiếu thật, giữ hiệu ứng), tệp âm thanh, thiết bị âm thanh, camera / card capture, quay màn hình, luồng mạng (RTMP / SRT / RTSP / HLS / UDP), trình duyệt web và tệp HTML cục bộ, tiêu đề, chữ chạy, đồng hồ, đếm ngược, bảng tỉ số, màu nền, sọc màu, input ảo.
- **Chuyển cảnh:** Cut, Fade, Wipe, Slide, Zoom, T-bar; 4 kênh overlay.
- **Âm thanh:** bộ trộn có đồng hồ mức, fader, tắt tiếng, âm thanh theo hình.
- **Đầu ra:** ghi MP4 (H.264 + AAC), stream RTMP, cửa sổ output toàn màn hình ra màn hình phụ / máy chiếu.
- **Điều khiển:** tab nhóm input, phím tắt tự cài (có phím toàn cục cho bút trình chiếu), lưu / mở dự án `.mtmix`.

## Phát triển

```powershell
npm install
npm run dev        # chạy app
npm test           # unit test (vitest)
npm run typecheck
npm run dist       # đóng gói zip + bản cài (cần ffmpeg trên PATH hoặc biến FFMPEG_PATH)
npm run release    # đăng lên GitHub Releases (xem "Phát hành bản mới")
```

Đặc tả: [docs/SPEC.md](docs/SPEC.md).

## Cập nhật tự động

Trong app: **Cài đặt → Cập nhật → Kiểm tra cập nhật → Cập nhật ngay**, tải xong bấm **Khởi động lại để hoàn tất**. App đọc bản phát hành mới nhất từ GitHub Releases của repo này (không cần token, không cài gì khi bạn chưa bấm nút). Mặc định MTMix tự kiểm tra yên lặng ~10 giây sau khi mở (tắt được trong tab Cập nhật) và hiện chấm xanh trên nút Cài đặt nếu có bản mới.

- **Bản cài đặt** (có `Uninstall MTMix.exe` cạnh `MTMix.exe`): tải `MTMix-Setup-<ver>.exe`, kiểm tra dung lượng và sha512 (nếu release có `latest.yml`), rồi chạy installer im lặng (`--updated /S --force-run`) sau khi MTMix thoát; installer tự mở lại app.
- **Bản giải nén (zip)**: tải `MTMix-<ver>-win-x64.zip`, giải nén vào thư mục tạm, rồi một script PowerShell chờ MTMix thoát, sao lưu thư mục app, chép bản mới đè lên, mở lại `MTMix.exe` và xoá bản sao lưu. Lỗi giữa chừng thì tự khôi phục bản cũ. Thư mục app phải ghi được (không nằm trong Program Files); nếu không, app báo lỗi và gợi ý tải thủ công.
- Dữ liệu người dùng (cài đặt, dự án) nằm ở `%APPDATA%`, không bị ảnh hưởng.
- Chạy `npm run dev` (không đóng gói) thì tính năng này tắt.

Biến môi trường để thử nghiệm: `MTMIX_UPDATE_API` (mặc định `https://api.github.com`), `MTMIX_UPDATE_REPO` (mặc định `mitaweb/mtmix`).

## Phát hành bản mới

1. Sửa `version` trong `package.json` (ví dụ `0.2.0`), commit và push.
2. Viết ghi chú phát hành vào `RELEASE_NOTES.md` (markdown đơn giản: `##` tiêu đề, `-` gạch đầu dòng; sẽ hiện trong tab Cập nhật) hoặc truyền `--notes "..."`.
3. `npm run dist` — tạo trong `release/`: `MTMix-<ver>-win-x64.zip`, `MTMix-Setup-<ver>.exe`, `.exe.blockmap`, `latest.yml`.
4. Đặt token (fine-grained, quyền **Contents: Read and write** cho repo) rồi chạy:

   ```powershell
   $env:GH_TOKEN = "<token>"
   npm run release              # hoặc: npm run release -- --notes "Sửa lỗi ..." / --dry-run
   ```

   Script tạo release nháp `v<ver>`, tải lên đủ 4 tệp rồi mới công bố (để app không thấy bản dở dang). Nó từ chối chạy nếu tag đã tồn tại, thiếu tệp, `latest.yml` sai phiên bản, hoặc không có ghi chú. Token không bao giờ được in ra.

Tên tệp phải đúng mẫu trên: app tìm đúng `MTMix-Setup-<ver>.exe` / `MTMix-<ver>-win-x64.zip` theo tag `v<ver>`. Bản có hậu tố (`-beta`) hoặc release nháp / pre-release bị bỏ qua.

## Giấy phép bên thứ ba

Bản phát hành kèm **FFmpeg** (bản build của gyan.dev), phát hành theo giấy phép **GPL v3**. Mã nguồn FFmpeg: <https://ffmpeg.org/download.html> và <https://github.com/GyanD/codexffmpeg>. Tệp giấy phép nằm trong `resources/ffmpeg/` của bản phát hành. MTMix gọi FFmpeg như một chương trình riêng.

Ứng dụng được xây dựng trên Electron / Chromium; giấy phép đi kèm nằm trong thư mục bản phát hành (`LICENSE.electron.txt`, `LICENSES.chromium.html`).
