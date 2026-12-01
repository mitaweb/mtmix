# MTMix — Spec (MVP)

MTMix là phần mềm sản xuất video trực tiếp (live production / switcher) chạy trên Windows desktop, lấy cảm hứng từ cách làm việc của vMix nhưng là sản phẩm riêng: tên, giao diện, icon đều là của MTMix. UI bằng tiếng Việt.

## Stack (đã chốt)

- Electron + Vite + React 18 + TypeScript, scaffold bằng `electron-vite` (main / preload / renderer).
- Tailwind CSS v3. Icon: `lucide-react`. Không dùng emoji làm icon.
- State: `zustand`. Logic nghiệp vụ là hàm thuần (pure) để test được.
- Test: `vitest` (unit, cho logic thuần). `npm test` phải chạy xanh.
- Compositor: Canvas 2D ở renderer, 1920×1080, 30 fps, vòng lặp `requestAnimationFrame` (giới hạn theo fps).
- Encode / stream: FFmpeg cục bộ (miễn phí). Tìm `ffmpeg` trên PATH; cho phép ghi đè đường dẫn trong Cài đặt. Không dùng API trả phí.

## Khái niệm (glossary)

- **Input**: một nguồn hình/tiếng. Loại: `camera` (getUserMedia), `screen` (desktopCapturer), `video` (file mp4/webm/mov), `image` (png/jpg), `color` (màu nền), `title` (chữ/lower-third vẽ bằng canvas, sửa được text).
- **Preview**: input đang chuẩn bị (khung trái, viền xanh lá).
- **Program**: input đang phát ra ngoài (khung phải, viền đỏ). Đây là thứ được ghi / stream.
- **Transition**: chuyển Preview → Program. Loại: `cut`, `fade`, `wipe` (trái→phải), `slide`, `zoom`. Có thời lượng (ms, mặc định 500). T-bar kéo tay (0..1).
- **Overlay channel**: 4 kênh overlay (1–4) vẽ đè lên Program theo thứ tự; mỗi kênh bật/tắt một input (thường là title / ảnh PNG trong suốt), có fade in/out.
- **Output**: Ghi hình (record), Stream RTMP, Cửa sổ output fullscreen (chọn màn hình).

## Chức năng MVP

1. **Quản lý input**: thêm (menu "Thêm input" chọn loại), xoá, đổi tên, sắp xếp. Danh sách input ở dải dưới, mỗi ô có thumbnail live, số thứ tự, tên, nút: Preview, Cut, Fade (quick play), Overlay 1–4, loa (mute), thanh volume. Ô đang ở Program viền đỏ, ở Preview viền xanh.
   - `video`: loop on/off, play/pause/restart, có âm thanh.
   - `camera`: chọn thiết bị video + audio.
   - `screen`: chọn màn hình / cửa sổ.
   - `title`: chỉnh tiêu đề + phụ đề, màu, vị trí (lower-third mặc định), font Be Vietnam Pro.
2. **Preview / Program** hai màn hình lớn ở trên, giữa là cột transition: nút Cut, Fade, Wipe, Slide, Zoom + ô thời lượng + T-bar dọc.
3. **Overlay 1–4**: nút bật/tắt toàn cục cho từng kênh.
4. **Audio mixer** (panel phải): mỗi input có âm thanh có fader, mute, meter (WebAudio AnalyserNode), master fader + meter. "Audio follows video" tuỳ chọn cho từng input. Mix ra một `MediaStreamAudioDestinationNode`.
5. **Ghi hình**: `canvas.captureStream(30)` + audio mix → `MediaRecorder` (webm, vp9/opus); chunks gửi qua IPC sang main, main pipe vào ffmpeg để ra MP4 (H.264 + AAC) trong thư mục chọn được (mặc định `Videos/MTMix`). Có đồng hồ thời gian ghi.
6. **Stream RTMP**: cùng nguồn MediaRecorder → main → `ffmpeg -i pipe:0 -c:v libx264 -preset veryfast -b:v <kbps> -g 60 -c:a aac -b:a 160k -f flv <rtmp_url>/<key>`. Cài đặt: URL, stream key (lưu cục bộ, ẩn khi hiển thị), bitrate. Trạng thái: Offline / Đang kết nối / LIVE / Lỗi (hiển thị log stderr ffmpeg rút gọn). Nút Stream và Ghi chạy độc lập (có thể cả hai cùng lúc — dùng một ffmpeg với tee muxer hoặc hai tiến trình, tuỳ cách đơn giản hơn).
7. **Output fullscreen**: mở BrowserWindow thứ hai fullscreen trên màn hình chọn được, hiển thị Program (truyền frame bằng `MediaStream` qua... cách đơn giản nhất: cửa sổ output tự nhận stream qua `window.opener`/BroadcastChannel không được giữa các BrowserWindow — dùng `webContents` + `MessagePort` hoặc vẽ lại từ ImageBitmap gửi qua `postMessage` transferable; chọn cách chạy được và mượt).
8. **Preset**: Lưu / Mở dự án (`.mtmix` JSON: inputs, đường dẫn file, title text, cấu hình audio, overlay, cài đặt stream trừ stream key).
9. **Phím tắt**: `1`–`9` đưa input vào Preview; `Space` = Cut; `Enter` = transition mặc định (Fade); `F1`–`F4` bật/tắt overlay 1–4; `Ctrl+S` lưu.
10. **Thanh trạng thái**: FPS render thực tế, độ phân giải, trạng thái REC / LIVE, CPU của ffmpeg nếu dễ lấy (không bắt buộc).

## Kiến trúc (module sâu, giao diện nhỏ)

```
src/
  main/            # Electron main: cửa sổ, IPC, ffmpeg process, file dialog, lưu settings
    ffmpeg/        # buildRecordArgs(), buildStreamArgs() (pure, có test), FfmpegSession
  preload/         # contextBridge API typed: window.mtmix.*
  shared/          # types dùng chung (Input, Transition, ProjectFile, IPC channel names)
  renderer/
    engine/
      transitions.ts   # pure: computeTransitionFrame(type, progress) -> draw params (có test)
      compositor.ts    # vòng render: vẽ preview, program (+transition), overlays
      sources/         # mỗi loại input một class implement InputSource { draw(ctx, rect, alpha), dispose(), audioNode? }
      audio.ts         # AudioMixer
      output.ts        # MediaRecorder -> IPC chunks
    store/         # zustand: production state + actions (pure reducer có test)
    ui/            # components React
```

- `contextIsolation: true`, `nodeIntegration: false`. Mọi thứ Node đi qua preload.
- Chỉ dùng Canvas 2D; không dựng WebGL ở MVP.
- Transition tiến triển theo thời gian thực (performance.now), không theo số frame.

## Thiết kế giao diện

- Theme tối kiểu phòng điều khiển broadcast: nền `#0B0D12`, panel `#141821`, viền `#232A36`, chữ `#E6E9EF`, chữ phụ `#8A93A6`.
- Màu ngữ nghĩa: Program/LIVE/REC đỏ `#EF4444`, Preview xanh lá `#22C55E`, accent indigo `#6366F1` cho nút chính/focus, cảnh báo `#F59E0B`.
- Font: Be Vietnam Pro (bundle local qua `@fontsource/be-vietnam-pro`, không gọi Google Fonts lúc chạy), số dùng `tabular-nums`.
- Mật độ cao, gọn như công cụ chuyên nghiệp; bo góc nhỏ (4–6px); focus-visible rõ; tương phản chữ ≥ 4.5:1; mọi nút có `title`/aria-label tiếng Việt; tôn trọng `prefers-reduced-motion` cho animation UI (không ảnh hưởng transition video).
- Bố cục 1 cửa sổ: thanh trên (logo MTMix, nút Lưu/Mở, Cài đặt), hàng giữa [Preview | cột Transition | Program], panel phải Audio mixer, dải dưới danh sách input (cuộn ngang), thanh dưới cùng: Overlay 1–4, Ghi, Stream, Output, trạng thái.

## Tiêu chí xong

- `npm install && npm run dev` mở được app; thêm được input màu, ảnh, video, title, camera, màn hình; chuyển Preview→Program bằng Cut/Fade/Wipe/Slide/Zoom và T-bar; overlay title lên Program.
- `npm test` xanh; `npm run typecheck` sạch; `npm run build` thành công.
- Ghi ra file MP4 phát lại được; stream RTMP chạy được tới một server RTMP cục bộ/thật (kiểm tra bằng log ffmpeg).
