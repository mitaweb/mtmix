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
```

Đặc tả: [docs/SPEC.md](docs/SPEC.md).

## Giấy phép bên thứ ba

Bản phát hành kèm **FFmpeg** (bản build của gyan.dev), phát hành theo giấy phép **GPL v3**. Mã nguồn FFmpeg: <https://ffmpeg.org/download.html> và <https://github.com/GyanD/codexffmpeg>. Tệp giấy phép nằm trong `resources/ffmpeg/` của bản phát hành. MTMix gọi FFmpeg như một chương trình riêng.

Ứng dụng được xây dựng trên Electron / Chromium; giấy phép đi kèm nằm trong thư mục bản phát hành (`LICENSE.electron.txt`, `LICENSES.chromium.html`).
